package com.paytrack.transaction.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BillPayResponse {
    private String txnRef;
    private String status;
    private String billerCategory;
    private String providerName;
    private String consumerNumber;
    private String billerRef;
    private BigDecimal amount;
    private LocalDateTime createdAt;
}
