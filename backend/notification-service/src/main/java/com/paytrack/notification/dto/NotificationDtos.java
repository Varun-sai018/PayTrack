package com.paytrack.notification.dto;

import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;

public final class NotificationDtos {

    private NotificationDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class NotificationDto {
        private String id;
        private String type;
        private String title;
        private String message;
        private String referenceId;
        private String severity;
        private boolean read;
        private LocalDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class NotificationFeedResponse {
        private long unreadCount;
        private List<NotificationDto> items;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PreferencesDto {
        private boolean transactionAlerts;
        private boolean budgetAlerts;
        @Builder.Default
        private Boolean budgetEmailAlerts = true;
        private boolean splitAlerts;
        private boolean securityAlerts;

        @Pattern(regexp = "^(INR|USD|EUR|GBP|JPY)$", message = "Unsupported currency")
        private String currency;
    }
}
