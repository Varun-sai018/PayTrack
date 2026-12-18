package com.paytrack.auth.controller;

import com.paytrack.auth.AuthService;
import com.paytrack.auth.dto.ApiResponse;
import com.paytrack.auth.dto.MpinVerifyResponse;
import com.paytrack.auth.dto.UserLookupResponse;
import com.paytrack.auth.dto.VerifyMpinRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/internal/auth")
@RequiredArgsConstructor
public class InternalAuthController {

    private final AuthService authService;

    @GetMapping("/users/by-upi/{upiId}")
    public ResponseEntity<ApiResponse<UserLookupResponse>> getByUpi(@PathVariable("upiId") String upiId) {
        UserLookupResponse userLookup = authService.lookupUserByUpi(upiId);
        return ResponseEntity.ok(ApiResponse.success(userLookup, "User found"));
    }

    @GetMapping("/users/{userId}")
    public ResponseEntity<ApiResponse<UserLookupResponse>> getByUserId(@PathVariable("userId") String userId) {
        UserLookupResponse userLookup = authService.lookupUserByUserId(userId);
        return ResponseEntity.ok(ApiResponse.success(userLookup, "User found"));
    }

    @PostMapping("/users/{userId}/mpin/verify")
    public ResponseEntity<ApiResponse<MpinVerifyResponse>> verifyMpin(
            @PathVariable("userId") String userId,
            @RequestBody(required = false) VerifyMpinRequest request) {
        MpinVerifyResponse response = authService.verifyMpin(userId, request);
        return ResponseEntity.ok(ApiResponse.success(response, "MPIN verified"));
    }
}
