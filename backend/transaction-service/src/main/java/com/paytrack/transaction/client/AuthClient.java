package com.paytrack.transaction.client;

import com.paytrack.transaction.dto.ApiResponse;
import com.paytrack.transaction.dto.MpinVerifyResponse;
import com.paytrack.transaction.dto.UserLookupDto;
import com.paytrack.transaction.dto.VerifyMpinRequest;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

@FeignClient(name = "auth-service", configuration = WalletClient.Config.class)
public interface AuthClient {

    @GetMapping("/internal/auth/users/by-upi/{upiId}")
    ApiResponse<UserLookupDto> lookupUserByUpi(
            @PathVariable("upiId") String upiId,
            @RequestHeader("X-Internal-Key") String internalKey
    );

    @GetMapping("/internal/auth/users/{userId}")
    ApiResponse<UserLookupDto> getCurrentUser(
            @PathVariable("userId") String userId
    );

    @PostMapping("/internal/auth/users/{userId}/mpin/verify")
    ApiResponse<MpinVerifyResponse> verifyMpin(
            @PathVariable("userId") String userId,
            @RequestBody VerifyMpinRequest request
    );
}
