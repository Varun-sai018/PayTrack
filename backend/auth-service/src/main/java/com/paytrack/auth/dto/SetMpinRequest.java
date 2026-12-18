package com.paytrack.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SetMpinRequest {

    @NotBlank(message = "Current password is required")
    private String currentPassword;

    @NotBlank(message = "Wallet MPIN is required")
    @Pattern(regexp = "^(\\d{4}|\\d{6})$", message = "Wallet MPIN must be 4 or 6 digits")
    private String mpin;
}
