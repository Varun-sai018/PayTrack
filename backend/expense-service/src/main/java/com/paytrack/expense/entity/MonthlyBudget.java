package com.paytrack.expense.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(
        name = "monthly_budgets",
        uniqueConstraints = @UniqueConstraint(name = "uk_budget_user_cat_month", columnNames = {"user_id", "category", "budget_month"})
)
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MonthlyBudget {

    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "user_id", nullable = false, length = 36)
    private String userId;

    @Column(nullable = false, length = 50)
    private String category;

    @Column(name = "budget_month", nullable = false, length = 7)
    private String budgetMonth; // yyyy-MM

    @Column(name = "limit_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal limitAmount;

    @Column(name = "alert_threshold_percent")
    @Builder.Default
    private Integer alertThresholdPercent = 85;

    @Column(name = "last_alert_level", length = 20)
    @Builder.Default
    private String lastAlertLevel = "OK"; // OK, WARNING, EXCEEDED

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID().toString();
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (updatedAt == null) updatedAt = LocalDateTime.now();
        if (lastAlertLevel == null) lastAlertLevel = "OK";
        if (alertThresholdPercent == null || alertThresholdPercent < 1 || alertThresholdPercent > 99) {
            alertThresholdPercent = 85;
        }
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
