package com.paytrack.notification.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Entity
@Table(name = "notification_preferences")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class NotificationPreference {

    @Id
    @Column(name = "user_id", length = 36)
    private String userId;

    @Column(name = "email", length = 255)
    private String email;

    @Column(name = "transaction_alerts", nullable = false)
    @Builder.Default
    private boolean transactionAlerts = true;

    @Column(name = "budget_alerts", nullable = false)
    @Builder.Default
    private boolean budgetAlerts = true;

    @Column(name = "budget_email_alerts")
    @Builder.Default
    private Boolean budgetEmailAlerts = true;

    @Column(name = "split_alerts", nullable = false)
    @Builder.Default
    private boolean splitAlerts = true;

    @Column(name = "security_alerts", nullable = false)
    @Builder.Default
    private boolean securityAlerts = true;

    @Column(name = "currency", nullable = false, length = 10)
    @Builder.Default
    private String currency = "INR";

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    @PreUpdate
    protected void onTouch() {
        updatedAt = LocalDateTime.now();
        if (currency == null || currency.isBlank()) currency = "INR";
        if (budgetEmailAlerts == null) budgetEmailAlerts = true;
    }
}
