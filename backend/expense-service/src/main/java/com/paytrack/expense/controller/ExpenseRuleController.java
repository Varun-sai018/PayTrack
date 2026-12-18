package com.paytrack.expense.controller;

import com.paytrack.expense.dto.ApiResponse;
import com.paytrack.expense.dto.BudgetAndRuleDtos.*;
import com.paytrack.expense.service.ExpenseBudgetService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/expenses/rules")
@RequiredArgsConstructor
public class ExpenseRuleController {

    private final ExpenseBudgetService budgetService;

    @GetMapping
    public ResponseEntity<ApiResponse<CategoryRulesResponse>> getRules() {
        return ResponseEntity.ok(ApiResponse.success(budgetService.getRules(), "Category rules retrieved"));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<CategoryRuleDto>> createRule(@Valid @RequestBody CreateCategoryRuleRequest request) {
        return ResponseEntity.ok(ApiResponse.success(budgetService.createRule(request), "Category rule created"));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteRule(@PathVariable String id) {
        budgetService.deleteRule(id);
        return ResponseEntity.ok(ApiResponse.success(null, "Category rule deleted"));
    }
}
