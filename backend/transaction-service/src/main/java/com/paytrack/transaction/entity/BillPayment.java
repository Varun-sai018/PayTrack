package com.paytrack.transaction.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "bill_payments")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BillPayment {

    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "txn_id", nullable = false)
    private Long txnId;

    @Column(name = "txn_ref", nullable = false, length = 36)
    private String txnRef;

    @Column(name = "biller_category", nullable = false, length = 20)
    private String billerCategory; // ELECTRICITY, DTH, BROADBAND

    @Column(name = "provider_name", nullable = false, length = 100)
    private String providerName;

    @Column(name = "consumer_number", nullable = false, length = 50)
    private String consumerNumber;

    @Column(name = "biller_ref", nullable = true, length = 100)
    private String billerRef;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID().toString();
        if (createdAt == null) createdAt = LocalDateTime.now();
    }
}
