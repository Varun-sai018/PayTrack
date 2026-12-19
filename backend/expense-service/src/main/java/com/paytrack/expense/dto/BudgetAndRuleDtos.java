package com.paytrack.expense.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;

public final class BudgetAndRuleDtos {

    private BudgetAndRuleDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UpsertBudgetRequest {
        @NotBlank(message = "Category is required")
        private String category;

        private String month; // optional yyyy-MM, defaults to current month

        @NotNull(message = "Budget limit amount is required")
        @DecimalMin(value = "1.00", message = "Budget limit must be at least 1.00")
        private BigDecimal limitAmount;

        @Min(value = 1, message = "Alert threshold must be between 1 and 99")
        @Max(value = 99, message = "Alert threshold must be between 1 and 99")
        private Integer alertThresholdPercent;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class BudgetStatusDto {
        private String id;
        private String category;
        private String month;
        private BigDecimal limitAmount;
        private BigDecimal spentAmount;
        private BigDecimal remainingAmount;
        private double percentUsed;
        private int alertThresholdPercent;
        private String alertLevel; // OK, WARNING, EXCEEDED
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateCategoryRuleRequest {
        @NotBlank(message = "Keyword is required")
        private String keyword;

        @NotBlank(message = "Category is required")
        private String category;

        private Integer priority;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CategoryRuleDto {
        private String id;
        private String keyword;
        private String category;
        private String matchOn;
        private int priority;
        private boolean custom;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CategoryRulesResponse {
        private List<CategoryRuleDto> customRules;
        private List<CategoryRuleDto> systemRules;
    }
}
