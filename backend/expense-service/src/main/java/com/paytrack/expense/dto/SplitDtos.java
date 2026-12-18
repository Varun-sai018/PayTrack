package com.paytrack.expense.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class SplitDtos {

    private SplitDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateSplitRequest {
        @NotBlank(message = "Split title is required")
        private String title;

        @NotNull(message = "Total amount is required")
        @DecimalMin(value = "2.00", message = "Total split amount must be at least 2.00")
        private BigDecimal totalAmount;

        private String category;

        private Long expenseId;

        @NotEmpty(message = "At least one participant is required")
        @Valid
        private List<ParticipantInput> participants;

        @Builder.Default
        private boolean includeCreatorInEqualSplit = true;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ParticipantInput {
        @NotBlank(message = "Participant UPI ID is required")
        private String upiId;

        private BigDecimal amount; // optional — omitted means equal split
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SettleShareRequest {
        @NotBlank(message = "Settlement transaction reference is required")
        private String txnRef;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ParticipantShareDto {
        private String id;
        private String splitId;
        private String participantUserId;
        private String participantUpiId;
        private String participantName;
        private BigDecimal shareAmount;
        private String status;
        private String settlementTxnRef;
        private LocalDateTime settledAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SplitDto {
        private String id;
        private Long expenseId;
        private String creatorUserId;
        private String creatorUpiId;
        private String creatorName;
        private String title;
        private String category;
        private BigDecimal totalAmount;
        private LocalDateTime createdAt;
        private List<ParticipantShareDto> participants;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class OwedShareDto {
        private String shareId;
        private String splitId;
        private String title;
        private String category;
        private BigDecimal totalAmount;
        private BigDecimal shareAmount;
        private String creatorUpiId;
        private String creatorName;
        private String status;
        private String settlementTxnRef;
        private LocalDateTime settledAt;
        private LocalDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SplitOverviewResponse {
        private List<SplitDto> createdByMe;
        private List<OwedShareDto> owedByMe;
    }
}
