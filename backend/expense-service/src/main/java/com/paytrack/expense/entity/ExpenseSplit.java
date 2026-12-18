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
@Table(name = "expense_splits")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExpenseSplit {

    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "expense_id", nullable = true)
    private Long expenseId;

    @Column(name = "creator_user_id", nullable = false, length = 36)
    private String creatorUserId;

    @Column(name = "creator_upi_id", nullable = false, length = 255)
    private String creatorUpiId;

    @Column(name = "creator_name", nullable = false, length = 255)
    private String creatorName;

    @Column(nullable = false, length = 255)
    private String title;

    @Column(nullable = false, length = 50)
    @Builder.Default
    private String category = "OTHER";

    @Column(name = "total_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal totalAmount;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID().toString();
        if (createdAt == null) createdAt = LocalDateTime.now();
    }
}
