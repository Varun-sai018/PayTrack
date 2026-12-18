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
@Table(name = "expense_split_participants")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ExpenseSplitParticipant {

    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "split_id", nullable = false, length = 36)
    private String splitId;

    @Column(name = "participant_user_id", nullable = false, length = 36)
    private String participantUserId;

    @Column(name = "participant_upi_id", nullable = false, length = 255)
    private String participantUpiId;

    @Column(name = "participant_name", nullable = false, length = 255)
    private String participantName;

    @Column(name = "share_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal shareAmount;

    @Column(nullable = false, length = 20)
    @Builder.Default
    private String status = "PENDING"; // PENDING, PAID, DECLINED

    @Column(name = "settlement_txn_ref", length = 64)
    private String settlementTxnRef;

    @Column(name = "settled_at")
    private LocalDateTime settledAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID().toString();
        if (status == null) status = "PENDING";
    }
}
