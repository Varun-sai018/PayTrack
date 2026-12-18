package com.paytrack.expense.controller;

import com.paytrack.expense.dto.ApiResponse;
import com.paytrack.expense.dto.BudgetAndRuleDtos.*;
import com.paytrack.expense.service.ExpenseBudgetService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/expenses/budgets")
@RequiredArgsConstructor
public class ExpenseBudgetController {

    private final ExpenseBudgetService budgetService;

    @PutMapping
    public ResponseEntity<ApiResponse<BudgetStatusDto>> upsertBudget(@Valid @RequestBody UpsertBudgetRequest request) {
        return ResponseEntity.ok(ApiResponse.success(budgetService.upsertBudget(request), "Monthly budget saved"));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<BudgetStatusDto>>> getBudgets(
            @RequestParam(required = false) String month) {
        return ResponseEntity.ok(ApiResponse.success(budgetService.getBudgets(month), "Monthly budgets retrieved"));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteBudget(@PathVariable String id) {
        budgetService.deleteBudget(id);
        return ResponseEntity.ok(ApiResponse.success(null, "Monthly budget deleted"));
    }
}
