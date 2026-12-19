package com.paytrack.auth.service;

import com.paytrack.auth.AuthService;
import com.paytrack.auth.dto.ChangePasswordRequest;
import com.paytrack.auth.dto.ForgotPasswordRequest;
import com.paytrack.auth.dto.KycRequestDto;
import com.paytrack.auth.dto.KycStatusResponse;
import com.paytrack.auth.dto.MpinVerifyResponse;
import com.paytrack.auth.dto.RegisterRequest;
import com.paytrack.auth.dto.ResetPasswordRequest;
import com.paytrack.auth.dto.SetMpinRequest;
import com.paytrack.auth.dto.UpdateProfileRequest;
import com.paytrack.auth.dto.UserDto;
import com.paytrack.auth.dto.VerifyMpinRequest;
import com.paytrack.auth.entity.KycRequest;
import com.paytrack.auth.entity.PasswordResetToken;
import com.paytrack.auth.entity.RefreshToken;
import com.paytrack.auth.entity.User;
import com.paytrack.auth.exception.BusinessException;
import com.paytrack.auth.repository.KycRequestRepository;
import com.paytrack.auth.repository.PasswordResetTokenRepository;
import com.paytrack.auth.repository.RefreshTokenRepository;
import com.paytrack.auth.repository.UserRepository;
import com.paytrack.auth.util.JwtUtil;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.Properties;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private KycRequestRepository kycRequestRepository;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private AuthenticationManager authenticationManager;

    @Mock
    private JwtUtil jwtUtil;

    @Mock
    private org.springframework.amqp.rabbit.core.RabbitTemplate rabbitTemplate;

    @InjectMocks
    private AuthService authService;

    private RegisterRequest validRegisterRequest;

    @BeforeEach
    void setUp() {
        validRegisterRequest = RegisterRequest.builder()
                .fullName("Test User")
                .email("test@example.com")
                .password("Password123")
                .phone("9876543210")
                .build();
    }

    @Test
    void register_shouldCreateUserAndReturnDto() {
        // Given
        when(userRepository.existsByEmail(anyString())).thenReturn(false);
        when(userRepository.existsByPhone(anyString())).thenReturn(false);
        when(passwordEncoder.encode(anyString())).thenReturn("encodedPassword");
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // When
        UserDto result = authService.register(validRegisterRequest);

        // Then
        assertThat(result).isNotNull();
        assertThat(result.getEmail()).isEqualTo("test@example.com");
        assertThat(result.getFullName()).isEqualTo("Test User");
        assertThat(result.getPhone()).isEqualTo("9876543210");
        assertThat(result.getUpiId()).isNotNull();
        assertThat(result.getUpiId()).endsWith("@paytrack");
        assertThat(result.getKycStatus()).isEqualTo("NOT_SUBMITTED");
        assertThat(result.getAccountStatus()).isEqualTo("ACTIVE");

        verify(userRepository).save(any(User.class));
    }

    @Test
    void register_shouldThrowWhenEmailExists() {
        // Given
        when(userRepository.existsByEmail(anyString())).thenReturn(true);

        // When/Then
        assertThatThrownBy(() -> authService.register(validRegisterRequest))
                .isInstanceOf(com.paytrack.auth.exception.BusinessException.class)
                .hasMessageContaining("Email already exists");
    }

    @Test
    void register_shouldThrowWhenPhoneExists() {
        // Given
        when(userRepository.existsByEmail(anyString())).thenReturn(false);
        when(userRepository.existsByPhone(anyString())).thenReturn(true);

        // When/Then
        assertThatThrownBy(() -> authService.register(validRegisterRequest))
                .isInstanceOf(com.paytrack.auth.exception.BusinessException.class)
                .hasMessageContaining("Phone number already exists");
    }

    @Test
    void submitKyc_shouldCreateKycRequestAndUpdateUserStatus() {
        // Given
        String userId = "test-user-id";
        KycRequestDto kycRequestDto = KycRequestDto.builder()
                .docType("AADHAAR")
                .docNumber("123456789012")
                .build();

        User user = User.builder()
                .userId(userId)
                .email("test@example.com")
                .fullName("Test User")
                .kycStatus(User.KycStatus.NOT_SUBMITTED)
                .build();

        when(userRepository.findByUserId(userId)).thenReturn(Optional.of(user));
        when(kycRequestRepository.save(any(KycRequest.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // When
        KycRequestDto result = authService.submitKyc(userId, kycRequestDto);

        // Then
        assertThat(result).isNotNull();
        assertThat(result.getDocType()).isEqualTo("AADHAAR");
        assertThat(result.getDocNumber()).isEqualTo("123456789012");

        ArgumentCaptor<KycRequest> kycCaptor = ArgumentCaptor.forClass(KycRequest.class);
        verify(kycRequestRepository).save(kycCaptor.capture());
        assertThat(kycCaptor.getValue().getDocType()).isEqualTo(KycRequest.DocType.AADHAAR);
        assertThat(kycCaptor.getValue().getDocLast4()).isEqualTo("9012");
        assertThat(kycCaptor.getValue().getStatus()).isEqualTo(KycRequest.KycRequestStatus.PENDING);

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        assertThat(userCaptor.getValue().getKycStatus()).isEqualTo(User.KycStatus.PENDING);
    }

    @Test
    void submitKyc_shouldThrowWhenKycAlreadyPending() {
        // Given
        String userId = "test-user-id";
        KycRequestDto kycRequestDto = KycRequestDto.builder()
                .docType("AADHAAR")
                .docNumber("123456789012")
                .build();

        User user = User.builder()
                .userId(userId)
                .kycStatus(User.KycStatus.PENDING)
                .build();

        when(userRepository.findByUserId(userId)).thenReturn(Optional.of(user));

        // When/Then
        assertThatThrownBy(() -> authService.submitKyc(userId, kycRequestDto))
                .isInstanceOf(com.paytrack.auth.exception.BusinessException.class)
                .hasMessageContaining("KYC already pending review");
    }

    @Test
    void submitKyc_shouldThrowWhenKycAlreadyApproved() {
        // Given
        String userId = "test-user-id";
        KycRequestDto kycRequestDto = KycRequestDto.builder()
                .docType("AADHAAR")
                .docNumber("123456789012")
                .build();

        User user = User.builder()
                .userId(userId)
                .kycStatus(User.KycStatus.APPROVED)
                .build();

        when(userRepository.findByUserId(userId)).thenReturn(Optional.of(user));

        // When/Then
        assertThatThrownBy(() -> authService.submitKyc(userId, kycRequestDto))
                .isInstanceOf(com.paytrack.auth.exception.BusinessException.class)
                .hasMessageContaining("KYC already approved");
    }

    @Test
    void reviewKyc_shouldApproveAndUpdateUser() {
        // Given
        String kycId = "kyc-123";
        String userId = "user-123";
        String reviewerId = "admin-123";

        KycRequest kycRequest = KycRequest.builder()
                .id(kycId)
                .userId(userId)
                .docType(KycRequest.DocType.AADHAAR)
                .docLast4("9012")
                .status(KycRequest.KycRequestStatus.PENDING)
                .build();

        User user = User.builder()
                .userId(userId)
                .kycStatus(User.KycStatus.PENDING)
                .build();

        when(kycRequestRepository.findById(kycId)).thenReturn(Optional.of(kycRequest));
        when(userRepository.findByUserId(userId)).thenReturn(Optional.of(user));
        when(kycRequestRepository.save(any(KycRequest.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // When
        KycRequest result = authService.reviewKyc(kycId, "APPROVED", "Approved", reviewerId);

        // Then
        assertThat(result.getStatus()).isEqualTo(KycRequest.KycRequestStatus.APPROVED);
        assertThat(result.getRemarks()).isEqualTo("Approved");
        assertThat(result.getReviewedBy()).isEqualTo(reviewerId);
        assertThat(result.getReviewedAt()).isNotNull();

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        assertThat(userCaptor.getValue().getKycStatus()).isEqualTo(User.KycStatus.APPROVED);
    }

    @Test
    void reviewKyc_shouldRejectAndUpdateUser() {
        // Given
        String kycId = "kyc-123";
        String userId = "user-123";
        String reviewerId = "admin-123";

        KycRequest kycRequest = KycRequest.builder()
                .id(kycId)
                .userId(userId)
                .docType(KycRequest.DocType.AADHAAR)
                .docLast4("9012")
                .status(KycRequest.KycRequestStatus.PENDING)
                .build();

        User user = User.builder()
                .userId(userId)
                .kycStatus(User.KycStatus.PENDING)
                .build();

        when(kycRequestRepository.findById(kycId)).thenReturn(Optional.of(kycRequest));
        when(userRepository.findByUserId(userId)).thenReturn(Optional.of(user));
        when(kycRequestRepository.save(any(KycRequest.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // When
        KycRequest result = authService.reviewKyc(kycId, "REJECTED", "Rejected", reviewerId);

        // Then
        assertThat(result.getStatus()).isEqualTo(KycRequest.KycRequestStatus.REJECTED);

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        assertThat(userCaptor.getValue().getKycStatus()).isEqualTo(User.KycStatus.REJECTED);
    }

    @Test
    void reviewKyc_shouldThrowWhenAlreadyReviewed() {
        // Given
        String kycId = "kyc-123";

        KycRequest kycRequest = KycRequest.builder()
                .id(kycId)
                .status(KycRequest.KycRequestStatus.APPROVED)
                .build();

        when(kycRequestRepository.findById(kycId)).thenReturn(Optional.of(kycRequest));

        // When/Then
        assertThatThrownBy(() -> authService.reviewKyc(kycId, "APPROVED", "Approved", "admin"))
                .isInstanceOf(com.paytrack.auth.exception.BusinessException.class)
                .hasMessageContaining("KYC request already reviewed");
    }

    @Test
    void register_shouldAlwaysAssignCustomerRole() {
        when(userRepository.existsByEmail(anyString())).thenReturn(false);
        when(userRepository.existsByPhone(anyString())).thenReturn(false);
        when(passwordEncoder.encode(anyString())).thenReturn("encodedPassword");
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserDto result = authService.register(validRegisterRequest);

        assertThat(result.getRole()).isEqualTo("ROLE_CUSTOMER");
    }

    @Test
    void updateUserStatus_shouldAcceptSuspendedAndSyncActiveFlag() {
        User user = User.builder()
                .userId("u-1")
                .accountStatus(User.AccountStatus.ACTIVE)
                .active(true)
                .kycStatus(User.KycStatus.APPROVED)
                .build();
        when(userRepository.findByUserId("u-1")).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserDto suspended = authService.updateUserStatus("u-1", "SUSPENDED");
        assertThat(suspended.getAccountStatus()).isEqualTo("SUSPENDED");
        assertThat(suspended.isActive()).isFalse();
        verify(refreshTokenRepository).revokeAllByUserId("u-1");

        UserDto activated = authService.updateUserStatus("u-1", "ACTIVE");
        assertThat(activated.getAccountStatus()).isEqualTo("ACTIVE");
        assertThat(activated.isActive()).isTrue();
    }

    @Test
    void changePassword_shouldRejectWrongCurrentPasswordAndSaveNewOne() {
        User user = User.builder()
                .userId("u-1")
                .password("encodedOld")
                .build();
        when(userRepository.findByUserId("u-1")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong", "encodedOld")).thenReturn(false);

        assertThatThrownBy(() -> authService.changePassword("u-1",
                ChangePasswordRequest.builder().currentPassword("wrong").newPassword("NewPass123").build()))
                .isInstanceOf(BadCredentialsException.class);

        when(passwordEncoder.matches("oldPass", "encodedOld")).thenReturn(true);
        when(passwordEncoder.encode("NewPass123")).thenReturn("encodedNew");
        authService.changePassword("u-1",
                ChangePasswordRequest.builder().currentPassword("oldPass").newPassword("NewPass123").build());

        assertThat(user.getPassword()).isEqualTo("encodedNew");
        verify(userRepository).save(user);
    }

    @Test
    void forgotAndResetPassword_shouldIssueAndConsumeToken() {
        User user = User.builder()
                .userId("u-1")
                .email("test@example.com")
                .accountStatus(User.AccountStatus.ACTIVE)
                .active(true)
                .build();
        when(userRepository.findByEmail("test@example.com")).thenReturn(Optional.of(user));

        authService.forgotPassword(ForgotPasswordRequest.builder().email("test@example.com").build());

        ArgumentCaptor<PasswordResetToken> tokenCaptor = ArgumentCaptor.forClass(PasswordResetToken.class);
        verify(passwordResetTokenRepository).save(tokenCaptor.capture());
        PasswordResetToken saved = tokenCaptor.getValue();
        assertThat(saved.isUsed()).isFalse();

        when(passwordResetTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(saved));
        when(userRepository.findByUserId("u-1")).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("ResetPass123")).thenReturn("encodedReset");

        authService.resetPassword(ResetPasswordRequest.builder().token("any-raw-token").newPassword("ResetPass123").build());

        assertThat(saved.isUsed()).isTrue();
        assertThat(user.getPassword()).isEqualTo("encodedReset");
        verify(refreshTokenRepository).revokeAllByUserId("u-1");
    }

    @Test
    void forgotPassword_shouldSendEmailWithConfiguredFrontendUrlWhenMailConfigured() throws Exception {
        JavaMailSender mailSender = mock(JavaMailSender.class);
        MimeMessage mimeMessage = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);

        ReflectionTestUtils.setField(authService, "mailSender", mailSender);
        ReflectionTestUtils.setField(authService, "mailFrom", "sender@example.com");
        ReflectionTestUtils.setField(authService, "frontendUrl", "https://pay-track-sandy.vercel.app/");

        User user = User.builder()
                .userId("u-1")
                .fullName("Varun Sai")
                .email("user@example.com")
                .accountStatus(User.AccountStatus.ACTIVE)
                .active(true)
                .build();
        when(userRepository.findByEmail("user@example.com")).thenReturn(Optional.of(user));

        authService.forgotPassword(ForgotPasswordRequest.builder().email("user@example.com").build());

        verify(mailSender).send(mimeMessage);
        assertThat(mimeMessage.getSubject()).isEqualTo("Reset your PayTrack password");
        assertThat(mimeMessage.getAllRecipients()[0].toString()).contains("user@example.com");
    }

    @Test
    @SuppressWarnings("unchecked")
    void setMpin_andVerifyMpin_shouldEnforceRedisLockoutAfterFiveWrongAttempts() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(ops);
        ReflectionTestUtils.setField(authService, "stringRedisTemplate", redis);

        User user = User.builder()
                .userId("u-1")
                .password("encodedPass")
                .accountStatus(User.AccountStatus.ACTIVE)
                .active(true)
                .kycStatus(User.KycStatus.APPROVED)
                .build();
        when(userRepository.findByUserId("u-1")).thenReturn(Optional.of(user));

        // 1. Before MPIN set -> 403 MPIN_NOT_SET
        assertThatThrownBy(() -> authService.verifyMpin("u-1", new VerifyMpinRequest("1234")))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getErrorCode()).isEqualTo("MPIN_NOT_SET"));

        // 2. Setup MPIN verifies password and stores BCrypt hash
        when(passwordEncoder.matches("Pass@123", "encodedPass")).thenReturn(true);
        when(passwordEncoder.encode("2468")).thenReturn("encodedPin");
        when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));

        UserDto updated = authService.setMpin("u-1", new SetMpinRequest("Pass@123", "2468"));
        assertThat(updated.isHasMpin()).isTrue();
        assertThat(user.getMpinHash()).isEqualTo("encodedPin");

        // 3. Valid PIN passes
        when(redis.hasKey("mpin:lock:u-1")).thenReturn(false);
        when(passwordEncoder.matches("2468", "encodedPin")).thenReturn(true);
        MpinVerifyResponse ok = authService.verifyMpin("u-1", new VerifyMpinRequest("2468"));
        assertThat(ok.isValid()).isTrue();

        // 4. Wrong PIN increments attempts; 5th attempt triggers MPIN_LOCKED (423)
        when(passwordEncoder.matches("0000", "encodedPin")).thenReturn(false);
        when(ops.increment("mpin:fail:u-1")).thenReturn(1L, 5L);

        assertThatThrownBy(() -> authService.verifyMpin("u-1", new VerifyMpinRequest("0000")))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getErrorCode()).isEqualTo("INVALID_MPIN"));

        assertThatThrownBy(() -> authService.verifyMpin("u-1", new VerifyMpinRequest("0000")))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getErrorCode()).isEqualTo("MPIN_LOCKED"));
        verify(ops).set(eq("mpin:lock:u-1"), eq("1"), eq(15L), eq(TimeUnit.MINUTES));
    }
}