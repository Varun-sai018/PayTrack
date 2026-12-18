package com.paytrack.notification.service;

import com.paytrack.notification.UserContextHolder;
import com.paytrack.notification.dto.NotificationDtos.*;
import com.paytrack.notification.entity.Notification;
import com.paytrack.notification.entity.NotificationPreference;
import com.paytrack.notification.exception.GlobalExceptionHandler.BusinessException;
import com.paytrack.notification.repository.NotificationPreferenceRepository;
import com.paytrack.notification.repository.NotificationRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class NotificationAppService {

    private final NotificationRepository notificationRepository;
    private final NotificationPreferenceRepository preferenceRepository;

    @Transactional(readOnly = true)
    public NotificationFeedResponse getMyNotifications(int limit) {
        String userId = requireUserId();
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
        return toPrefDto(pref);
    }

    @Transactional
    public PreferencesDto updateMyPreferences(PreferencesDto request) {
        String userId = requireUserId();
        NotificationPreference pref = preferenceRepository.findById(userId)
                .orElseGet(() -> NotificationPreference.builder().userId(userId).build());
        pref.setTransactionAlerts(request.isTransactionAlerts());
        pref.setBudgetAlerts(request.isBudgetAlerts());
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
        if (preferenceRepository.findById(userId).isEmpty()) {
            preferenceRepository.save(NotificationPreference.builder().userId(userId).build());
        }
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
        if (userId == null || !isPreferenceEnabled(userId, PrefChannel.BUDGET)) return;
        String category = str(payload.get("category"));
        String month = str(payload.get("month"));
        String alertLevel = str(payload.get("alertLevel"));
        String spent = formatAmount(payload.get("spentAmount"));
        String limit = formatAmount(payload.get("limitAmount"));
        String pct = payload.get("percentUsed") != null ? payload.get("percentUsed").toString() : "80";

        boolean exceeded = "EXCEEDED".equalsIgnoreCase(alertLevel);
        saveNotification(
                userId,
                "BUDGET",
                exceeded ? "Budget Exceeded: " + category : "80%+ Budget Warning: " + category,
                "Spent ₹" + spent + " of ₹" + limit + " (" + pct + "%) for " + category + (month != null ? " in " + month : "") + ".",
                str(payload.get("budgetId")),
                exceeded ? "ALERT" : "WARNING"
        );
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
                .splitAlerts(p.isSplitAlerts())
                .securityAlerts(p.isSecurityAlerts())
                .currency(p.getCurrency())
                .build();
    }
}
