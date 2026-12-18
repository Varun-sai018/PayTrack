package com.paytrack.transaction.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BillPayRequest {

    @NotBlank(message = "Biller category is required")
    @Pattern(regexp = "(?i)(ELECTRICITY|DTH|BROADBAND)", message = "Biller category must be ELECTRICITY, DTH, or BROADBAND")
    private String billerCategory;

    @NotBlank(message = "Provider name is required")
    private String providerName;

    @NotBlank(message = "Consumer number is required")
    @Pattern(regexp = "^[A-Za-z0-9-]{6,24}$", message = "Consumer number must be 6 to 24 letters, digits, or hyphens")
    private String consumerNumber;

    @NotNull(message = "Amount is required")
    @DecimalMin(value = "10.00", message = "Bill amount must be at least 10.00")
    @DecimalMax(value = "10000.00", message = "Bill amount must not exceed 10000.00")
    private BigDecimal amount;

    private String category;

    @ToString.Exclude
    private String mpin;
}
