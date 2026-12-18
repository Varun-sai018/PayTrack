package com.paytrack.expense.controller;

import com.paytrack.expense.dto.ApiResponse;
import com.paytrack.expense.dto.SplitDtos.*;
import com.paytrack.expense.service.ExpenseSplitService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/expenses/splits")
@RequiredArgsConstructor
public class ExpenseSplitController {

    private final ExpenseSplitService splitService;

    @PostMapping
    public ResponseEntity<ApiResponse<SplitDto>> createSplit(@Valid @RequestBody CreateSplitRequest request) {
        return ResponseEntity.ok(ApiResponse.success(splitService.createSplit(request), "Split bill created successfully"));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<SplitOverviewResponse>> getSplits() {
        return ResponseEntity.ok(ApiResponse.success(splitService.getSplits(), "Splits retrieved successfully"));
    }

    @PostMapping("/shares/{shareId}/settle")
    public ResponseEntity<ApiResponse<OwedShareDto>> settleShare(
            @PathVariable String shareId,
            @Valid @RequestBody SettleShareRequest request) {
        return ResponseEntity.ok(ApiResponse.success(splitService.settleShare(shareId, request), "Split share settled"));
    }

    @PostMapping("/shares/{shareId}/decline")
    public ResponseEntity<ApiResponse<OwedShareDto>> declineShare(@PathVariable String shareId) {
        return ResponseEntity.ok(ApiResponse.success(splitService.declineShare(shareId), "Split share declined"));
    }
}
