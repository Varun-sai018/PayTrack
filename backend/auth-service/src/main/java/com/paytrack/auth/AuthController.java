package com.paytrack.auth;

import com.paytrack.auth.dto.ApiResponse;
import com.paytrack.auth.dto.ChangePasswordRequest;
import com.paytrack.auth.dto.ForgotPasswordRequest;
import com.paytrack.auth.dto.JwtResponse;
import com.paytrack.auth.dto.KycRequestDto;
import com.paytrack.auth.dto.KycStatusResponse;
import com.paytrack.auth.dto.LoginRequest;
import com.paytrack.auth.dto.RefreshTokenRequest;
import com.paytrack.auth.dto.RegisterRequest;
import com.paytrack.auth.dto.ResetPasswordRequest;
import com.paytrack.auth.dto.SetMpinRequest;
import com.paytrack.auth.dto.UpdateProfileRequest;
import com.paytrack.auth.dto.UserDto;
import com.paytrack.auth.dto.UserLookupResponse;
import com.paytrack.auth.entity.KycRequest;
import com.paytrack.auth.exception.JwtException;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;

    @PostMapping("/register")
    public ResponseEntity<ApiResponse<UserDto>> register(@Valid @RequestBody RegisterRequest registerRequest) {
        UserDto user = authService.register(registerRequest);
        return ResponseEntity.ok(ApiResponse.success(user, "User registered successfully"));
    }

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<JwtResponse>> login(@Valid @RequestBody LoginRequest loginRequest) {
        JwtResponse jwtResponse = authService.login(loginRequest);
        return ResponseEntity.ok(ApiResponse.success(jwtResponse, "Login successful"));
    }

    @PostMapping("/refresh")
    public ResponseEntity<ApiResponse<Map<String, String>>> refresh(@Valid @RequestBody RefreshTokenRequest request) {
        String accessToken = authService.refreshAccessToken(request.getRefreshToken());
        return ResponseEntity.ok(ApiResponse.success(Map.of("accessToken", accessToken), "Token refreshed"));
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<Void>> logout(@Valid @RequestBody RefreshTokenRequest request) {
        authService.logout(request.getRefreshToken());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<ApiResponse<Void>> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        authService.forgotPassword(request);
        return ResponseEntity.ok(ApiResponse.success(null,
                "If an account exists for that email, a password reset link has been generated"));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<ApiResponse<Void>> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request);
        return ResponseEntity.ok(ApiResponse.success(null, "Password has been reset successfully"));
    }

    @PutMapping("/profile")
    public ResponseEntity<ApiResponse<UserDto>> updateProfile(
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @Valid @RequestBody UpdateProfileRequest request) {
        UserDto updated = authService.updateProfile(requireUserId(userId), request);
        return ResponseEntity.ok(ApiResponse.success(updated, "Profile updated successfully"));
    }

    @PutMapping("/password")
    public ResponseEntity<ApiResponse<Void>> changePassword(
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @Valid @RequestBody ChangePasswordRequest request) {
        authService.changePassword(requireUserId(userId), request);
        return ResponseEntity.ok(ApiResponse.success(null, "Password updated successfully"));
    }

    @PutMapping("/mpin")
    public ResponseEntity<ApiResponse<UserDto>> setMpin(
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @Valid @RequestBody SetMpinRequest request) {
        UserDto updated = authService.setMpin(requireUserId(userId), request);
        return ResponseEntity.ok(ApiResponse.success(updated, "Wallet MPIN updated successfully"));
    }

    @DeleteMapping("/account")
    public ResponseEntity<ApiResponse<Void>> deactivateAccount(
            @RequestHeader(value = "X-User-Id", required = false) String userId) {
        authService.deactivateAccount(requireUserId(userId));
        return ResponseEntity.ok(ApiResponse.success(null, "Account deactivated successfully"));
    }

    @PostMapping("/kyc")
    public ResponseEntity<ApiResponse<KycRequestDto>> submitKyc(
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @Valid @RequestBody KycRequestDto request) {
        KycRequestDto result = authService.submitKyc(requireUserId(userId), request);
        return ResponseEntity.ok(ApiResponse.success(result, "KYC submitted successfully"));
    }

    @GetMapping("/kyc/status")
    public ResponseEntity<ApiResponse<KycStatusResponse>> getKycStatus(
            @RequestHeader(value = "X-User-Id", required = false) String userId) {
        KycStatusResponse status = authService.getKycStatus(requireUserId(userId));
        return ResponseEntity.ok(ApiResponse.success(status, "KYC status retrieved"));
    }

    @GetMapping("/users/lookup")
    public ResponseEntity<ApiResponse<UserLookupResponse>> lookupUser(@RequestParam String upiId) {
        UserLookupResponse response = authService.lookupUserByUpi(upiId);
        return ResponseEntity.ok(ApiResponse.success(response, "User found"));
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<UserDto>> getCurrentUser(
            @RequestHeader(value = "X-User-Id", required = false) String userId) {
        UserDto user = authService.getCurrentUser(requireUserId(userId));
        return ResponseEntity.ok(ApiResponse.success(user, "User details retrieved"));
    }

    // Admin endpoints
    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/admin/users")
    public ResponseEntity<ApiResponse<List<UserDto>>> getAdminUsers(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @RequestHeader(value = "X-User-Roles", required = false) String userRoles,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String status) {
        validateAdmin(userRole, userRoles);
        List<UserDto> users = authService.getAllUsers(page, size);
        return ResponseEntity.ok(ApiResponse.success(users, "Users retrieved"));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping("/admin/users/{id}/status")
    public ResponseEntity<ApiResponse<UserDto>> updateUserStatus(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @RequestHeader(value = "X-User-Roles", required = false) String userRoles,
            @PathVariable String id,
            @RequestParam String status) {
        validateAdmin(userRole, userRoles);
        UserDto user = authService.updateUserStatus(id, status);
        return ResponseEntity.ok(ApiResponse.success(user, "User status updated"));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping("/admin/users/{id}/kyc")
    public ResponseEntity<ApiResponse<UserDto>> updateUserKyc(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @RequestHeader(value = "X-User-Roles", required = false) String userRoles,
            @PathVariable String id,
            @RequestParam String status) {
        validateAdmin(userRole, userRoles);
        UserDto user = authService.updateUserKycStatus(id, status);
        return ResponseEntity.ok(ApiResponse.success(user, "User KYC status updated"));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/admin/kyc")
    public ResponseEntity<ApiResponse<List<KycRequest>>> getAdminKyc(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @RequestHeader(value = "X-User-Roles", required = false) String userRoles,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String status) {
        validateAdmin(userRole, userRoles);
        List<KycRequest> requests = authService.getKycRequests(status);
        return ResponseEntity.ok(ApiResponse.success(requests, "KYC requests retrieved"));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping("/admin/kyc/{id}/review")
    public ResponseEntity<ApiResponse<KycRequest>> reviewKyc(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            @RequestHeader(value = "X-User-Roles", required = false) String userRoles,
            @PathVariable String id,
            @RequestParam String decision,
            @RequestParam(required = false) String remarks,
            @RequestHeader(value = "X-User-Id", required = false) String reviewerId) {
        validateAdmin(userRole, userRoles);
        KycRequest request = authService.reviewKyc(id, decision, remarks, reviewerId);
        return ResponseEntity.ok(ApiResponse.success(request, "KYC reviewed"));
    }

    @GetMapping("/health")
    public ResponseEntity<String> healthCheck() {
        return ResponseEntity.ok("Auth Service is running");
    }

    private String requireUserId(String userId) {
        if (userId == null || userId.isBlank()) {
            throw new JwtException("Authenticated user context missing");
        }
        return userId;
    }

    private void validateAdmin(String role, String roles) {
        if (!hasAdminRole(role) && !hasAdminRole(roles)) {
            throw new AccessDeniedException("Admin access required");
        }
    }

    private boolean hasAdminRole(String roleHeader) {
        if (roleHeader == null || roleHeader.isBlank()) {
            return false;
        }
        for (String token : roleHeader.split(",")) {
            String normalized = token.trim().toUpperCase();
            if ("ADMIN".equals(normalized) || "ROLE_ADMIN".equals(normalized)) {
                return true;
            }
        }
        return false;
    }
}
