package com.paytrack.auth;

import com.paytrack.auth.dto.ChangePasswordRequest;
import com.paytrack.auth.dto.ForgotPasswordRequest;
import com.paytrack.auth.dto.JwtResponse;
import com.paytrack.auth.dto.ResetPasswordRequest;
import com.paytrack.auth.dto.UpdateProfileRequest;
import com.paytrack.auth.dto.KycRequestDto;
import com.paytrack.auth.dto.KycStatusResponse;
import com.paytrack.auth.dto.LoginRequest;
import com.paytrack.auth.dto.MpinVerifyResponse;
import com.paytrack.auth.dto.RegisterRequest;
import com.paytrack.auth.dto.ResetPasswordRequest;
import com.paytrack.auth.dto.SetMpinRequest;
import com.paytrack.auth.dto.UpdateProfileRequest;
import com.paytrack.auth.dto.UserDto;
import com.paytrack.auth.dto.UserLookupResponse;
import com.paytrack.auth.dto.VerifyMpinRequest;
import com.paytrack.auth.entity.KycRequest;
import com.paytrack.auth.entity.PasswordResetToken;
import com.paytrack.auth.entity.RefreshToken;
import com.paytrack.auth.entity.User;
import com.paytrack.auth.event.UserRegisteredEvent;
import com.paytrack.auth.exception.BusinessException;
import com.paytrack.auth.exception.ResourceNotFoundException;
import com.paytrack.auth.repository.KycRequestRepository;
import com.paytrack.auth.repository.PasswordResetTokenRepository;
import com.paytrack.auth.repository.RefreshTokenRepository;
import com.paytrack.auth.repository.UserRepository;
import com.paytrack.auth.util.JwtUtil;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.web.util.HtmlUtils;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuthService {

    private final UserRepository userRepository;
    private final KycRequestRepository kycRequestRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtUtil jwtUtil;
    private final RabbitTemplate rabbitTemplate;
    private final SecureRandom secureRandom = new SecureRandom();

    @Autowired(required = false)
    private StringRedisTemplate stringRedisTemplate;

    @Autowired(required = false)
    private JavaMailSender mailSender;

    @Value("${spring.mail.username:}")
    private String mailFrom = "";

    @Value("${paytrack.frontend.url:http://localhost:3000}")
    private String frontendUrl = "http://localhost:3000";

    @Value("${paytrack.mpin.max-attempts:5}")
    private int maxMpinAttempts = 5;

    @Value("${paytrack.mpin.lockout-minutes:15}")
    private int mpinLockoutMinutes = 15;

    @Transactional
    public UserDto register(RegisterRequest registerRequest) {
        log.info("Registering new user: {}", registerRequest.getEmail());

        if (userRepository.existsByEmail(registerRequest.getEmail())) {
            throw new BusinessException("Email already exists");
        }

        if (userRepository.existsByPhone(registerRequest.getPhone())) {
            throw new BusinessException("Phone number already exists");
        }

        // Generate UPI ID
        String upiId = generateUpiId(registerRequest.getFullName());

        User user = User.builder()
                .userId(UUID.randomUUID().toString())
                .email(registerRequest.getEmail())
                .fullName(registerRequest.getFullName())
                .password(passwordEncoder.encode(registerRequest.getPassword()))
                .phone(registerRequest.getPhone())
                .upiId(upiId)
                .role("ROLE_CUSTOMER")
                .active(true)
                .build();

        User savedUser = userRepository.save(user);
        log.info("User registered successfully: {}", savedUser.getEmail());

        // Publish user registered event
        try {
            if (rabbitTemplate != null) {
                UserRegisteredEvent event = UserRegisteredEvent.fromUser(
                        savedUser.getUserId(),
                        savedUser.getEmail(),
                        savedUser.getFullName(),
                        savedUser.getRole()
                );
                rabbitTemplate.convertAndSend(
                        "notification.exchange",
                        "user.registered",
                        event
                );
                log.info("Published user.registered event for user: {}", savedUser.getEmail());
            }
        } catch (Exception e) {
            log.warn("Could not publish user.registered event to RabbitMQ: {}", e.getMessage());
        }

        return convertToDto(savedUser);
    }

    public JwtResponse login(LoginRequest loginRequest) {
        log.info("User login attempt: {}", loginRequest.getEmail());

        User user = userRepository.findByEmail(loginRequest.getEmail())
                .orElseThrow(() -> new BadCredentialsException("Invalid email or password"));

        if (user.getAccountStatus() != User.AccountStatus.ACTIVE || !user.isActive()) {
            throw new BusinessException("Account is blocked or suspended");
        }

        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(loginRequest.getEmail(), loginRequest.getPassword()));

        SecurityContextHolder.getContext().setAuthentication(authentication);

        String accessToken = jwtUtil.generateAccessToken(user);
        String refreshToken = jwtUtil.generateRefreshToken(user);

        // Store refresh token
        storeRefreshToken(user.getUserId(), refreshToken);

        log.info("User logged in successfully: {}", user.getEmail());

        return JwtResponse.builder()
                .accessToken(accessToken)
                .refreshToken(refreshToken)
                .expiresAt(jwtUtil.getExpirationTime(accessToken))
                .user(convertToDto(user))
                .build();
    }

    @Transactional
    public String refreshAccessToken(String refreshToken) {
        RefreshToken storedToken = refreshTokenRepository.findByTokenHash(hashToken(refreshToken))
                .orElseThrow(() -> new BusinessException("Invalid refresh token"));

        if (storedToken.isExpired() || storedToken.isRevoked()) {
            throw new BusinessException("Refresh token expired or revoked");
        }

        User user = userRepository.findByUserId(storedToken.getUserId())
                .orElseThrow(() -> new BusinessException("User not found"));

        if (user.getAccountStatus() != User.AccountStatus.ACTIVE || !user.isActive()) {
            throw new BusinessException("Account is blocked or suspended");
        }

        return jwtUtil.generateAccessToken(user);
    }

    @Transactional
    public void logout(String refreshToken) {
        RefreshToken storedToken = refreshTokenRepository.findByTokenHash(hashToken(refreshToken))
                .orElseThrow(() -> new BusinessException("Invalid refresh token"));
        storedToken.revoke();
        refreshTokenRepository.save(storedToken);
    }

    @Transactional
    public KycRequestDto submitKyc(String userId, KycRequestDto request) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (user.getKycStatus() == User.KycStatus.PENDING) {
            throw new BusinessException("KYC already pending review");
        }

        if (user.getKycStatus() == User.KycStatus.APPROVED) {
            throw new BusinessException("KYC already approved");
        }

        // Create KYC request
        KycRequest kycRequest = KycRequest.builder()
                .userId(userId)
                .docType(KycRequest.DocType.valueOf(request.getDocType()))
                .docLast4(request.getDocNumber().substring(request.getDocNumber().length() - 4))
                .status(KycRequest.KycRequestStatus.PENDING)
                .build();

        kycRequestRepository.save(kycRequest);

        // Update user KYC status
        user.setKycStatus(User.KycStatus.PENDING);
        userRepository.save(user);

        publishAuthNotification("kyc.submitted", Map.of(
                "userId", user.getUserId(),
                "docType", kycRequest.getDocType().name(),
                "docLast4", kycRequest.getDocLast4()
        ));

        return request;
    }

    public KycStatusResponse getKycStatus(String userId) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        KycRequest latestRequest = kycRequestRepository.findLatestByUserId(userId).orElse(null);

        return KycStatusResponse.builder()
                .kycStatus(user.getKycStatus().name())
                .remarks(latestRequest != null ? latestRequest.getRemarks() : null)
                .build();
    }

    public UserDto getCurrentUser(String userId) {
        return userRepository.findByUserId(userId)
                .map(this::convertToDto)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with userId: " + userId));
    }

    public UserLookupResponse lookupUserByUpi(String upiId) {
        User user = userRepository.findByUpiId(upiId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        return convertToLookupResponse(user);
    }

    public UserLookupResponse lookupUserByUserId(String userId) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with userId: " + userId));

        return convertToLookupResponse(user);
    }

    private UserLookupResponse convertToLookupResponse(User user) {
        String maskedName = maskName(user.getFullName());

        return UserLookupResponse.builder()
                .userId(user.getUserId())
                .maskedName(maskedName)
                .upiId(user.getUpiId())
                .accountStatus(user.getAccountStatus() != null ? user.getAccountStatus().name() : null)
                .kycStatus(user.getKycStatus() != null ? user.getKycStatus().name() : null)
                .build();
    }

    @Transactional
    public UserDto updateProfile(String userId, UpdateProfileRequest request) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with userId: " + userId));

        user.setFullName(request.getFullName().trim());
        if (request.getPhone() != null && !request.getPhone().isBlank()) {
            String newPhone = request.getPhone().trim();
            if (!newPhone.equals(user.getPhone())) {
                if (userRepository.existsByPhone(newPhone)) {
                    throw new BusinessException("Phone number already exists");
                }
                user.setPhone(newPhone);
            }
        }

        User saved = userRepository.save(user);
        log.info("Updated profile for userId: {}", userId);
        return convertToDto(saved);
    }

    @Transactional
    public void changePassword(String userId, ChangePasswordRequest request) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with userId: " + userId));

        if (!passwordEncoder.matches(request.getCurrentPassword(), user.getPassword())) {
            throw new BadCredentialsException("Current password is incorrect");
        }

        user.setPassword(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(user);
        publishAuthNotification("security.password.changed", Map.of(
                "userId", userId,
                "email", user.getEmail() != null ? user.getEmail() : ""
        ));
        log.info("Password updated for userId: {}", userId);
    }

    @Transactional
    public UserDto setMpin(String userId, SetMpinRequest request) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with userId: " + userId));

        if (!passwordEncoder.matches(request.getCurrentPassword(), user.getPassword())) {
            throw new BadCredentialsException("Current password is incorrect");
        }

        String pin = request.getMpin() != null ? request.getMpin().trim() : "";
        if (!pin.matches("^(\\d{4}|\\d{6})$")) {
            throw new BusinessException("VALIDATION_ERROR", "Wallet MPIN must be 4 or 6 digits", HttpStatus.BAD_REQUEST);
        }

        user.setMpinHash(passwordEncoder.encode(pin));
        User saved = userRepository.save(user);
        clearMpinLockout(userId);
        publishAuthNotification("security.mpin.updated", Map.of(
                "userId", userId,
                "email", saved.getEmail() != null ? saved.getEmail() : ""
        ));
        log.info("Wallet MPIN configured for userId: {}", userId);
        return convertToDto(saved);
    }

    public MpinVerifyResponse verifyMpin(String userId, VerifyMpinRequest request) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with userId: " + userId));

        if (!user.hasMpin()) {
            throw new BusinessException(
                    "MPIN_NOT_SET",
                    "Please set your Wallet MPIN in Settings > Security before making payments",
                    HttpStatus.FORBIDDEN
            );
        }

        String lockKey = "mpin:lock:" + userId;
        String failKey = "mpin:fail:" + userId;

        if (stringRedisTemplate != null && Boolean.TRUE.equals(stringRedisTemplate.hasKey(lockKey))) {
            Long ttl = stringRedisTemplate.getExpire(lockKey, TimeUnit.MINUTES);
            long mins = ttl != null && ttl > 0 ? ttl : mpinLockoutMinutes;
            throw new BusinessException(
                    "MPIN_LOCKED",
                    "Wallet MPIN locked after multiple failed attempts. Try again in " + mins + " minute(s).",
                    HttpStatus.LOCKED
            );
        }

        String pin = request != null && request.getMpin() != null ? request.getMpin().trim() : "";
        if (pin.isEmpty()) {
            throw new BusinessException("MPIN_REQUIRED", "Enter your Wallet MPIN to authorize this payment", HttpStatus.BAD_REQUEST);
        }

        if (passwordEncoder.matches(pin, user.getMpinHash())) {
            clearMpinLockout(userId);
            return MpinVerifyResponse.builder()
                    .valid(true)
                    .remainingAttempts(maxMpinAttempts)
                    .locked(false)
                    .build();
        }

        int failed = incrementMpinFailures(failKey, lockKey);
        if (failed >= maxMpinAttempts) {
            throw new BusinessException(
                    "MPIN_LOCKED",
                    "Too many incorrect MPIN attempts. Wallet payments locked for " + mpinLockoutMinutes + " minute(s).",
                    HttpStatus.LOCKED
            );
        }
        int remaining = Math.max(1, maxMpinAttempts - failed);
        throw new BusinessException(
                "INVALID_MPIN",
                "Incorrect Wallet MPIN (" + remaining + " attempt" + (remaining == 1 ? "" : "s") + " remaining)",
                HttpStatus.UNAUTHORIZED
        );
    }

    private int incrementMpinFailures(String failKey, String lockKey) {
        if (stringRedisTemplate == null) {
            return 1;
        }
        Long count = stringRedisTemplate.opsForValue().increment(failKey);
        int attempts = count != null ? count.intValue() : 1;
        if (attempts == 1) {
            stringRedisTemplate.expire(failKey, mpinLockoutMinutes, TimeUnit.MINUTES);
        }
        if (attempts >= maxMpinAttempts) {
            stringRedisTemplate.opsForValue().set(lockKey, "1", mpinLockoutMinutes, TimeUnit.MINUTES);
            stringRedisTemplate.delete(failKey);
        }
        return attempts;
    }

    private void clearMpinLockout(String userId) {
        if (stringRedisTemplate == null) {
            return;
        }
        stringRedisTemplate.delete("mpin:fail:" + userId);
        stringRedisTemplate.delete("mpin:lock:" + userId);
    }

    @Transactional
    public void deactivateAccount(String userId) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with userId: " + userId));

        user.setActive(false);
        user.setAccountStatus(User.AccountStatus.BLOCKED);
        userRepository.save(user);
        refreshTokenRepository.revokeAllByUserId(userId);
        log.info("Deactivated account for userId: {}", userId);
    }

    @Transactional
    public void forgotPassword(ForgotPasswordRequest request) {
        userRepository.findByEmail(request.getEmail().trim()).ifPresent(user -> {
            if (user.getAccountStatus() != User.AccountStatus.ACTIVE || !user.isActive()) {
                return;
            }
            passwordResetTokenRepository.invalidateActiveTokensForUser(user.getUserId());

            byte[] randomBytes = new byte[32];
            secureRandom.nextBytes(randomBytes);
            String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);

            PasswordResetToken resetToken = PasswordResetToken.builder()
                    .id(UUID.randomUUID().toString())
                    .userId(user.getUserId())
                    .tokenHash(hashToken(rawToken))
                    .expiresAt(LocalDateTime.now().plusMinutes(15))
                    .used(false)
                    .build();
            passwordResetTokenRepository.save(resetToken);

            publishAuthNotification(com.paytrack.auth.config.RabbitMQConfig.FORGOT_PASSWORD_ROUTING_KEY, Map.of(
                    "userId", user.getUserId(),
                    "email", user.getEmail()
            ));
            String baseUrl = (frontendUrl != null && !frontendUrl.isBlank() ? frontendUrl.trim() : "http://localhost:3000")
                    .replaceAll("/+$", "");
            String resetLink = baseUrl + "/reset-password?token=" + rawToken;
            sendPasswordResetEmail(user, resetLink);
        });
    }

    private void sendPasswordResetEmail(User user, String resetLink) {
        if (mailSender == null || mailFrom == null || mailFrom.isBlank()) {
            log.info("Password reset requested for {}. Dev reset link: {}", user.getEmail(), resetLink);
            return;
        }
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            try {
                helper.setFrom(new InternetAddress(mailFrom.trim(), "PayTrack"));
            } catch (Exception ignored) {
                helper.setFrom(mailFrom.trim());
            }
            helper.setTo(user.getEmail());
            helper.setSubject("Reset your PayTrack password");

            String firstName = (user.getFullName() != null && !user.getFullName().isBlank())
                    ? user.getFullName().trim().split("\\s+")[0]
                    : "there";
            String safeName = HtmlUtils.htmlEscape(firstName);
            String safeLink = HtmlUtils.htmlEscape(resetLink);

            String plainText = "Hi " + firstName + ",\n\n"
                    + "We received a request to reset your PayTrack account password.\n"
                    + "Open this link within 15 minutes to choose a new password:\n\n"
                    + resetLink + "\n\n"
                    + "If you didn't request this, you can safely ignore this email.\n"
                    + "— PayTrack";

            String htmlBody = """
                    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;padding:28px 24px;background:#faf9f6;color:#1b1d22;">
                      <div style="background:#ffffff;border:1px solid #e5e4df;border-radius:14px;padding:28px;">
                        <p style="margin:0 0 12px;font-size:13px;font-weight:700;letter-spacing:.04em;color:#1b1d22;">PAYTRACK</p>
                        <h2 style="margin:0 0 12px;font-size:20px;color:#1b1d22;">Reset your password</h2>
                        <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#4a4e58;">
                          Hi %s, we received a request to reset the password for your PayTrack account. Click the button below within <strong>15 minutes</strong> to choose a new password.
                        </p>
                        <p style="margin:0 0 22px;">
                          <a href="%s" style="display:inline-block;padding:12px 22px;background:#1b1d22;color:#ffffff;text-decoration:none;border-radius:9px;font-size:14px;font-weight:600;">Reset Password</a>
                        </p>
                        <p style="margin:0 0 8px;font-size:12px;color:#6b707c;">Or paste this link into your browser:</p>
                        <p style="margin:0 0 18px;font-size:12px;word-break:break-all;color:#1b1d22;">%s</p>
                        <p style="margin:0;font-size:12px;color:#6b707c;">If you didn't request this password reset, you can safely ignore this email.</p>
                      </div>
                    </div>
                    """.formatted(safeName, safeLink, safeLink);

            helper.setText(plainText, htmlBody);
            mailSender.send(message);
            log.info("Password reset email sent to {}", user.getEmail());
        } catch (Exception ex) {
            log.error("Failed to send password reset email to {}: {}", user.getEmail(), ex.getMessage());
        }
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        PasswordResetToken resetToken = passwordResetTokenRepository.findByTokenHash(hashToken(request.getToken()))
                .orElseThrow(() -> new BusinessException("Invalid or expired password reset token"));

        if (resetToken.isUsed() || resetToken.isExpired()) {
            throw new BusinessException("Invalid or expired password reset token");
        }

        User user = userRepository.findByUserId(resetToken.getUserId())
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        user.setPassword(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(user);

        resetToken.markUsed();
        passwordResetTokenRepository.save(resetToken);
        refreshTokenRepository.revokeAllByUserId(user.getUserId());
        publishAuthNotification("security.password.changed", Map.of(
                "userId", user.getUserId(),
                "email", user.getEmail() != null ? user.getEmail() : ""
        ));
        log.info("Password reset completed for userId: {}", user.getUserId());
    }

    public List<UserDto> getAllUsers(int page, int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 200);
        PageRequest pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt", "id"));
        return userRepository.findAll(pageable).getContent().stream()
                .map(this::convertToDto)
                .toList();
    }

    @Transactional
    public UserDto updateUserStatus(String userId, String status) {
        if (status == null || status.isBlank()) {
            throw new BusinessException("Account status is required");
        }
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        User.AccountStatus newStatus;
        try {
            newStatus = User.AccountStatus.valueOf(status.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw new BusinessException("Invalid account status: " + status);
        }

        user.setAccountStatus(newStatus);
        user.setActive(newStatus == User.AccountStatus.ACTIVE);
        userRepository.save(user);

        if (newStatus != User.AccountStatus.ACTIVE) {
            refreshTokenRepository.revokeAllByUserId(userId);
        }

        return convertToDto(user);
    }

    public UserDto updateUserKycStatus(String userId, String kycStatus) {
        User user = userRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        user.setKycStatus(User.KycStatus.valueOf(kycStatus));
        userRepository.save(user);
        publishAuthNotification("kyc.reviewed", Map.of(
                "userId", user.getUserId(),
                "decision", user.getKycStatus().name(),
                "remarks", ""
        ));

        return convertToDto(user);
    }

    public List<KycRequest> getKycRequests(String status) {
        List<KycRequest> list = (status != null && !status.isEmpty())
                ? kycRequestRepository.findByStatus(KycRequest.KycRequestStatus.valueOf(status))
                : kycRequestRepository.findAll();
        return list.stream()
                .sorted(Comparator.comparing(KycRequest::getSubmittedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    @Transactional
    public KycRequest reviewKyc(String kycId, String decision, String remarks, String reviewerId) {
        KycRequest kycRequest = kycRequestRepository.findById(kycId)
                .orElseThrow(() -> new ResourceNotFoundException("KYC request not found"));

        if (kycRequest.getStatus() != KycRequest.KycRequestStatus.PENDING) {
            throw new BusinessException("KYC request already reviewed");
        }

        User user = userRepository.findByUserId(kycRequest.getUserId())
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        kycRequest.setStatus(KycRequest.KycRequestStatus.valueOf(decision));
        kycRequest.setRemarks(remarks);
        kycRequest.setReviewedBy(reviewerId);
        kycRequest.setReviewedAt(LocalDateTime.now());

        if (decision.equals("APPROVED")) {
            user.setKycStatus(User.KycStatus.APPROVED);
        } else {
            user.setKycStatus(User.KycStatus.REJECTED);
        }

        userRepository.save(user);
        kycRequestRepository.save(kycRequest);

        publishAuthNotification("kyc.reviewed", Map.of(
                "userId", user.getUserId(),
                "decision", kycRequest.getStatus().name(),
                "remarks", remarks != null ? remarks : ""
        ));

        return kycRequest;
    }

    private String generateUpiId(String fullName) {
        String[] parts = fullName.trim().toLowerCase().split("\\s+");
        String first = parts.length > 0 ? parts[0] : "";
        String last = parts.length > 1 ? parts[parts.length - 1] : first;

        String baseUpiId = first + "." + last + "@paytrack";

        if (!userRepository.existsByUpiId(baseUpiId)) {
            return baseUpiId;
        }

        // Add random digits if collision
        String randomDigits = String.valueOf((int) (Math.random() * 1000));
        return first + "." + last + randomDigits + "@paytrack";
    }

    private String maskName(String fullName) {
        String[] parts = fullName.split("\\s+");
        StringBuilder masked = new StringBuilder();
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) masked.append(" ");
            String part = parts[i];
            if (!part.isEmpty()) {
                masked.append(part.charAt(0)).append("***");
            }
        }
        return masked.toString();
    }

    private void storeRefreshToken(String userId, String token) {
        RefreshToken refreshToken = RefreshToken.builder()
                .userId(userId)
                .tokenHash(hashToken(token))
                .expiresAt(LocalDateTime.now().plusDays(7))
                .build();
        refreshTokenRepository.save(refreshToken);
    }

    private String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return hexString.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 algorithm not available", e);
        }
    }

    private void publishAuthNotification(String routingKey, Map<String, Object> payload) {
        if (rabbitTemplate == null) {
            return;
        }
        try {
            Map<String, Object> msg = new HashMap<>(payload);
            msg.put("eventType", routingKey);
            rabbitTemplate.convertAndSend(com.paytrack.auth.config.RabbitMQConfig.EXCHANGE, routingKey, msg);
        } catch (Exception ex) {
            log.warn("Could not publish {} notification event: {}", routingKey, ex.getMessage());
        }
    }

    private UserDto convertToDto(User user) {
        return UserDto.builder()
                .id(user.getId())
                .userId(user.getUserId())
                .email(user.getEmail())
                .fullName(user.getFullName())
                .role(user.getRole())
                .phone(user.getPhone())
                .upiId(user.getUpiId())
                .kycStatus(user.getKycStatus().name())
                .accountStatus(user.getAccountStatus().name())
                .active(user.isActive())
                .hasMpin(user.hasMpin())
                .createdAt(user.getCreatedAt())
                .build();
    }
}