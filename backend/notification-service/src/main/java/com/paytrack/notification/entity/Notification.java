package com.paytrack.notification.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(
        name = "notifications",
        indexes = {
                @Index(name = "idx_notif_user_created", columnList = "user_id, created_at"),
                @Index(name = "idx_notif_user_read", columnList = "user_id, is_read")
        }
)
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Notification {

    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "user_id", nullable = false, length = 36)
    private String userId;

    @Column(nullable = false, length = 40)
    private String type; // PAYMENT, KYC, BUDGET, SPLIT, SECURITY, WELCOME

    @Column(nullable = false, length = 160)
    private String title;

    @Column(nullable = false, length = 500)
    private String message;

    @Column(name = "reference_id", length = 100)
    private String referenceId;

    @Column(nullable = false, length = 20)
    @Builder.Default
    private String severity = "INFO"; // INFO, SUCCESS, WARNING, ALERT

    @Column(name = "is_read", nullable = false)
    @Builder.Default
    private boolean read = false;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID().toString();
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (severity == null) severity = "INFO";
    }
}
