package com.paytrack.notification.service;

import com.paytrack.notification.UserContextHolder;
import com.paytrack.notification.dto.NotificationDtos.*;
import com.paytrack.notification.entity.Notification;
import com.paytrack.notification.entity.NotificationPreference;
import com.paytrack.notification.exception.GlobalExceptionHandler.BusinessException;
import com.paytrack.notification.repository.NotificationPreferenceRepository;
import com.paytrack.notification.repository.NotificationRepository;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.HtmlUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
@RequiredArgsConstructor
@Slf4j
public class NotificationAppService {

    private final NotificationRepository notificationRepository;
    private final NotificationPreferenceRepository preferenceRepository;

    @Autowired(required = false)
    private JavaMailSender mailSender;

    @Value("${spring.mail.username:}")
    private String mailFrom = "";

    @Value("${paytrack.frontend.url:http://localhost:3000}")
    private String frontendUrl = "http://localhost:3000";

    @Transactional
    public NotificationFeedResponse getMyNotifications(int limit) {
        String userId = requireUserId();
        syncUserEmailFromContext(userId);
        int safeLimit = Math.min(Math.max(limit, 1), 50);
        long unread = notificationRepository.countByUserIdAndReadFalse(userId);
        List<NotificationDto> items = notificationRepository
                .findByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(0, safeLimit))
                .stream()
                .map(this::toDto)
                .toList();
        return NotificationFeedResponse.builder()
                .unreadCount(unread)
                .items(items)
                .build();
    }

    @Transactional
    public NotificationDto markRead(String id) {
        String userId = requireUserId();
        Notification n = notificationRepository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "Notification not found", HttpStatus.NOT_FOUND));
        if (!n.isRead()) {
            n.setRead(true);
            n = notificationRepository.save(n);
        }
        return toDto(n);
    }

    @Transactional
    public int markAllRead() {
        String userId = requireUserId();
        return notificationRepository.markAllReadByUserId(userId);
    }

    @Transactional
    public PreferencesDto getMyPreferences() {
        String userId = requireUserId();
        NotificationPreference pref = preferenceRepository.findById(userId)
                .orElseGet(() -> preferenceRepository.save(NotificationPreference.builder().userId(userId).build()));
        String contextEmail = str(UserContextHolder.getEmail());
        if (contextEmail != null && !contextEmail.equalsIgnoreCase(pref.getEmail())) {
            pref.setEmail(contextEmail);
            pref = preferenceRepository.save(pref);
        }
        return toPrefDto(pref);
    }

    @Transactional
    public PreferencesDto updateMyPreferences(PreferencesDto request) {
        String userId = requireUserId();
        NotificationPreference pref = preferenceRepository.findById(userId)
                .orElseGet(() -> NotificationPreference.builder().userId(userId).build());
        String contextEmail = str(UserContextHolder.getEmail());
        if (contextEmail != null) {
            pref.setEmail(contextEmail);
        }
        pref.setTransactionAlerts(request.isTransactionAlerts());
        pref.setBudgetAlerts(request.isBudgetAlerts());
        if (request.getBudgetEmailAlerts() != null) {
            pref.setBudgetEmailAlerts(request.getBudgetEmailAlerts());
        }
        pref.setSplitAlerts(request.isSplitAlerts());
        pref.setSecurityAlerts(request.isSecurityAlerts());
        pref.setCurrency(request.getCurrency() != null && !request.getCurrency().isBlank() ? request.getCurrency() : "INR");
        return toPrefDto(preferenceRepository.save(pref));
    }

    // ---- Domain event handlers ----

    @Transactional
    public void handleUserRegistered(Map<String, Object> payload) {
        String userId = str(payload.get("userId"));
        if (userId == null) return;
        String name = str(payload.get("fullName"));
        String email = str(payload.get("email"));
        NotificationPreference pref = preferenceRepository.findById(userId)
                .orElseGet(() -> NotificationPreference.builder().userId(userId).build());
        if (email != null) {
            pref.setEmail(email);
        }
        preferenceRepository.save(pref);
        saveNotification(
                userId,
                "WELCOME",
                "Welcome to PayTrack" + (name != null ? ", " + name.split("\\s+")[0] : "") + "!",
                "Complete KYC verification and set your Wallet MPIN in Settings to unlock UPI transfers and bill payments.",
                userId,
                "INFO"
        );
    }

    @Transactional
    public void handleKycEvent(Map<String, Object> payload) {
        String userId = str(payload.get("userId"));
        if (userId == null || !isPreferenceEnabled(userId, PrefChannel.SECURITY)) return;
        String eventType = str(payload.get("eventType"));
        if ("kyc.submitted".equalsIgnoreCase(eventType)) {
            String docType = str(payload.get("docType"));
            String last4 = str(payload.get("docLast4"));
            saveNotification(
                    userId,
                    "KYC",
                    "KYC Verification Submitted",
                    "Your " + (docType != null ? docType : "ID") + (last4 != null ? " ending " + last4 : "") + " is under review.",
                    userId,
                    "INFO"
            );
            return;
        }
        String decision = str(payload.get("decision"));
        String remarks = str(payload.get("remarks"));
        boolean approved = "APPROVED".equalsIgnoreCase(decision);
        saveNotification(
                userId,
                "KYC",
                approved ? "KYC Approved" : "KYC Verification Update: " + (decision != null ? decision : "Reviewed"),
                approved
                        ? "Your identity is verified. You can now add money, pay bills, and transfer over UPI."
                        : "KYC review status: " + (decision != null ? decision : "REJECTED") + (remarks != null ? " — " + remarks : ""),
                userId,
                approved ? "SUCCESS" : "WARNING"
        );
    }

    @Transactional
    public void handleSecurityEvent(String routingKey, Map<String, Object> payload) {
        String userId = str(payload.get("userId"));
        if (userId == null || !isPreferenceEnabled(userId, PrefChannel.SECURITY)) return;
        String key = routingKey != null ? routingKey : str(payload.get("eventType"));
        if ("security.mpin.updated".equalsIgnoreCase(key)) {
            saveNotification(userId, "SECURITY", "Wallet MPIN Updated",
                    "Your Wallet MPIN was configured or updated successfully.", userId, "INFO");
        } else if ("password.reset".equalsIgnoreCase(key)) {
            saveNotification(userId, "SECURITY", "Password Reset Requested",
                    "A password reset link was generated for your account.", userId, "WARNING");
        } else {
            saveNotification(userId, "SECURITY", "Password Changed",
                    "Your PayTrack account password was updated.", userId, "INFO");
        }
    }

    @Transactional
    public void handlePaymentCompleted(Map<String, Object> payload) {
        String userId = str(payload.get("userId"));
        String receiverUserId = str(payload.get("receiverUserId"));
        String senderUpi = str(payload.get("senderUpiId"));
        String receiverUpi = str(payload.get("receiverUpiId"));
        String txnRef = str(payload.get("txnRef"));
        String type = str(payload.get("type"));
        String note = str(payload.get("note"));
        String amountStr = formatAmount(payload.get("amount"));

        if (userId != null && isPreferenceEnabled(userId, PrefChannel.TRANSACTION)) {
            String title = switch (type != null ? type.toUpperCase() : "PAYMENT") {
                case "QR" -> "QR Payment Sent · ₹" + amountStr;
                case "RECHARGE" -> "Mobile Recharge Completed · ₹" + amountStr;
                case "BILL" -> "Utility Bill Paid · ₹" + amountStr;
                default -> "Payment Sent · ₹" + amountStr;
            };
            String desc = (receiverUpi != null && !receiverUpi.isBlank())
                    ? "Sent ₹" + amountStr + " to " + receiverUpi + (note != null ? " (" + note + ")" : "")
                    : (note != null ? note : "Transaction " + txnRef + " completed for ₹" + amountStr);
            saveNotification(userId, "PAYMENT", title, desc, txnRef, "SUCCESS");
        }

        if (receiverUserId != null && !receiverUserId.equals(userId) && isPreferenceEnabled(receiverUserId, PrefChannel.TRANSACTION)) {
            String fromLabel = senderUpi != null && !senderUpi.isBlank() ? senderUpi : "a PayTrack user";
            saveNotification(
                    receiverUserId,
                    "PAYMENT",
                    "Money Received · +₹" + amountStr,
                    "Received ₹" + amountStr + " from " + fromLabel + (txnRef != null ? " (Ref: " + txnRef + ")" : ""),
                    txnRef,
                    "SUCCESS"
            );
        }
    }

    @Transactional
    @SuppressWarnings("unchecked")
    public void handleBudgetAlert(Map<String, Object> payload) {
        String userId = str(payload.get("userId"));
        if (userId == null) return;
        Optional<NotificationPreference> prefOpt = preferenceRepository.findById(userId);
        boolean inAppEnabled = prefOpt.map(NotificationPreference::isBudgetAlerts).orElse(true);
        if (!inAppEnabled) return;

        String category = str(payload.get("category"));
        String safeCategory = category != null ? category : "Expenses";
        String month = str(payload.get("month"));
        String alertLevel = str(payload.get("alertLevel"));
        String spent = formatAmount(payload.get("spentAmount"));
        String limit = formatAmount(payload.get("limitAmount"));
        String threshold = payload.get("thresholdPercent") != null ? payload.get("thresholdPercent").toString() : "85";
        String pct = payload.get("percentUsed") != null ? payload.get("percentUsed").toString() : threshold;

        boolean exceeded = "EXCEEDED".equalsIgnoreCase(alertLevel);
        saveNotification(
                userId,
                "BUDGET",
                exceeded ? "Budget Exceeded: " + safeCategory : threshold + "%+ Budget Warning: " + safeCategory,
                "Spent ₹" + spent + " of ₹" + limit + " (" + pct + "%) for " + safeCategory + (month != null ? " in " + month : "") + ".",
                str(payload.get("budgetId")),
                exceeded ? "ALERT" : "WARNING"
        );

        boolean emailEnabled = prefOpt.map(p -> p.getBudgetEmailAlerts() == null || p.getBudgetEmailAlerts()).orElse(true);
        if (!emailEnabled) return;

        String recipientEmail = str(payload.get("userEmail"));
        if (recipientEmail == null) {
            recipientEmail = prefOpt.map(NotificationPreference::getEmail).map(this::str).orElse(null);
        } else if (prefOpt.isPresent() && prefOpt.get().getEmail() == null) {
            NotificationPreference pref = prefOpt.get();
            pref.setEmail(recipientEmail);
            preferenceRepository.save(pref);
        }
        if (recipientEmail != null) {
            sendBudgetAlertEmail(recipientEmail, safeCategory, month, spent, limit, pct, threshold, exceeded);
        }
    }

    @Transactional
    @SuppressWarnings("unchecked")
    public void handleSplitEvent(String routingKey, Map<String, Object> payload) {
        String splitId = str(payload.get("splitId"));
        String title = str(payload.get("title"));
        String creatorUserId = str(payload.get("creatorUserId"));
        String creatorUpi = str(payload.get("creatorUpiId"));
        Object participantsObj = payload.get("participants");
        if (!(participantsObj instanceof List<?> list)) return;

        for (Object item : list) {
            if (!(item instanceof Map<?, ?> map)) continue;
            String participantId = str(map.get("userId"));
            String participantUpi = str(map.get("upiId"));
            String shareStr = formatAmount(map.get("shareAmount"));
            String txnRef = str(map.get("txnRef"));

            if ("split.settled".equalsIgnoreCase(routingKey)) {
                if (creatorUserId != null && isPreferenceEnabled(creatorUserId, PrefChannel.SPLIT)) {
                    saveNotification(
                            creatorUserId,
                            "SPLIT",
                            "Split Share Paid · +₹" + shareStr,
                            (participantUpi != null ? participantUpi : "Participant") + " settled ₹" + shareStr + " for \"" + title + "\"" +
                                    (txnRef != null && !txnRef.isBlank() ? " (Ref: " + txnRef + ")" : ""),
                            splitId,
                            "SUCCESS"
                    );
                }
            } else {
                if (participantId != null && isPreferenceEnabled(participantId, PrefChannel.SPLIT)) {
                    saveNotification(
                            participantId,
                            "SPLIT",
                            "New Split Bill: ₹" + shareStr,
                            (creatorUpi != null ? creatorUpi : "A friend") + " split \"" + title + "\" — your share is ₹" + shareStr + ".",
                            splitId,
                            "INFO"
                    );
                }
            }
        }
    }

    private enum PrefChannel { TRANSACTION, BUDGET, SPLIT, SECURITY }

    private boolean isPreferenceEnabled(String userId, PrefChannel channel) {
        return preferenceRepository.findById(userId)
                .map(pref -> switch (channel) {
                    case TRANSACTION -> pref.isTransactionAlerts();
                    case BUDGET -> pref.isBudgetAlerts();
                    case SPLIT -> pref.isSplitAlerts();
                    case SECURITY -> pref.isSecurityAlerts();
                })
                .orElse(true);
    }

    private void saveNotification(String userId, String type, String title, String message, String refId, String severity) {
        notificationRepository.save(Notification.builder()
                .userId(userId)
                .type(type)
                .title(title.length() > 160 ? title.substring(0, 160) : title)
                .message(message.length() > 500 ? message.substring(0, 500) : message)
                .referenceId(refId)
                .severity(severity)
                .read(false)
                .createdAt(LocalDateTime.now())
                .build());
    }

    private String str(Object val) {
        if (val == null) return null;
        String s = val.toString().trim();
        return s.isEmpty() ? null : s;
    }

    private String formatAmount(Object val) {
        if (val == null) return "0.00";
        try {
            return new BigDecimal(val.toString()).setScale(2, RoundingMode.HALF_UP).toPlainString();
        } catch (Exception ex) {
            return val.toString();
        }
    }

    private String requireUserId() {
        String userId = UserContextHolder.getUserId();
        if (userId == null || userId.isBlank()) {
            throw new BusinessException("UNAUTHORIZED", "Missing authenticated user context", HttpStatus.UNAUTHORIZED);
        }
        return userId;
    }

    private NotificationDto toDto(Notification n) {
        return NotificationDto.builder()
                .id(n.getId())
                .type(n.getType())
                .title(n.getTitle())
                .message(n.getMessage())
                .referenceId(n.getReferenceId())
                .severity(n.getSeverity())
                .read(n.isRead())
                .createdAt(n.getCreatedAt())
                .build();
    }

    private PreferencesDto toPrefDto(NotificationPreference p) {
        return PreferencesDto.builder()
                .transactionAlerts(p.isTransactionAlerts())
                .budgetAlerts(p.isBudgetAlerts())
                .budgetEmailAlerts(p.getBudgetEmailAlerts() == null || p.getBudgetEmailAlerts())
                .splitAlerts(p.isSplitAlerts())
                .securityAlerts(p.isSecurityAlerts())
                .currency(p.getCurrency())
                .build();
    }

    private void syncUserEmailFromContext(String userId) {
        String email = str(UserContextHolder.getEmail());
        if (email == null) return;
        NotificationPreference pref = preferenceRepository.findById(userId)
                .orElseGet(() -> NotificationPreference.builder().userId(userId).build());
        if (!email.equalsIgnoreCase(pref.getEmail())) {
            pref.setEmail(email);
            preferenceRepository.save(pref);
        }
    }

    private void sendBudgetAlertEmail(String recipientEmail, String category, String month,
                                      String spentStr, String limitStr, String pct,
                                      String threshold, boolean exceeded) {
        if (mailSender == null || mailFrom == null || mailFrom.isBlank()) {
            return;
        }
        try {
            BigDecimal spentVal = parseDecimal(spentStr);
            BigDecimal limitVal = parseDecimal(limitStr);
            BigDecimal diff = limitVal.subtract(spentVal);
            String remainingText = diff.compareTo(BigDecimal.ZERO) >= 0
                    ? "Remaining budget: ₹" + diff.setScale(2, RoundingMode.HALF_UP).toPlainString()
                    : "Over budget by: ₹" + diff.abs().setScale(2, RoundingMode.HALF_UP).toPlainString();

            String baseUrl = (frontendUrl != null && !frontendUrl.isBlank() ? frontendUrl.trim() : "http://localhost:3000")
                    .replaceAll("/+$", "");
            String expensesUrl = baseUrl + "/expenses";

            String subject = exceeded
                    ? "PayTrack Alert: " + category + " budget exceeded (" + pct + "%)"
                    : "PayTrack Reminder: " + category + " spending reached " + pct + "%";

            String monthLabel = month != null ? " (" + month + ")" : "";
            String plainText = "PayTrack Budget Reminder\n\n"
                    + "Category: " + category + monthLabel + "\n"
                    + "Spent: ₹" + spentStr + " of ₹" + limitStr + " (" + pct + "%)\n"
                    + "Alert threshold: " + (exceeded ? "100% exceeded" : threshold + "% reached") + "\n"
                    + remainingText + "\n\n"
                    + "Review your expenses and budgets: " + expensesUrl + "\n";

            String badgeColor = exceeded ? "#b42318" : "#b54708";
            String badgeBg = exceeded ? "#fef3f2" : "#fffaeb";
            String badgeText = exceeded ? "Budget Exceeded (100%+)" : HtmlUtils.htmlEscape(threshold) + "%+ Spending Reminder";

            String htmlBody = """
                    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;padding:28px 24px;background:#faf9f6;color:#1b1d22;">
                      <div style="background:#ffffff;border:1px solid #e5e4df;border-radius:14px;padding:28px;">
                        <p style="margin:0 0 12px;font-size:13px;font-weight:700;letter-spacing:.04em;color:#1b1d22;">PAYTRACK</p>
                        <span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600;background:%s;color:%s;margin-bottom:14px;">%s</span>
                        <h2 style="margin:0 0 10px;font-size:20px;color:#1b1d22;">%s budget update%s</h2>
                        <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#4a4e58;">
                          You have spent <strong>₹%s</strong> out of your <strong>₹%s</strong> monthly limit (<strong>%s%%</strong>).
                        </p>
                        <div style="background:#faf9f6;border:1px solid #e5e4df;border-radius:10px;padding:12px 14px;margin:0 0 20px;font-size:13px;color:#1b1d22;">
                          %s
                        </div>
                        <p style="margin:0;">
                          <a href="%s" style="display:inline-block;padding:12px 22px;background:#1b1d22;color:#ffffff;text-decoration:none;border-radius:9px;font-size:14px;font-weight:600;">View Expenses &amp; Budgets</a>
                        </p>
                      </div>
                    </div>
                    """.formatted(
                    badgeBg,
                    badgeColor,
                    badgeText,
                    HtmlUtils.htmlEscape(category),
                    HtmlUtils.htmlEscape(monthLabel),
                    HtmlUtils.htmlEscape(spentStr),
                    HtmlUtils.htmlEscape(limitStr),
                    HtmlUtils.htmlEscape(pct),
                    HtmlUtils.htmlEscape(remainingText),
                    HtmlUtils.htmlEscape(expensesUrl)
            );

            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            try {
                helper.setFrom(new InternetAddress(mailFrom.trim(), "PayTrack"));
            } catch (Exception ignored) {
                helper.setFrom(mailFrom.trim());
            }
            helper.setTo(recipientEmail);
            helper.setSubject(subject);
            helper.setText(plainText, htmlBody);
            mailSender.send(message);
            log.info("Budget alert email sent to {} for category {} ({}%)", recipientEmail, category, pct);
        } catch (Exception ex) {
            log.error("Failed to send budget alert email to {}: {}", recipientEmail, ex.getMessage());
        }
    }

    private BigDecimal parseDecimal(String val) {
        try {
            return new BigDecimal(val);
        } catch (Exception ex) {
            return BigDecimal.ZERO;
        }
    }
}
