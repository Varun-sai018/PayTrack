package com.paytrack.expense.repository;

import com.paytrack.expense.entity.MonthlyBudget;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface MonthlyBudgetRepository extends JpaRepository<MonthlyBudget, String> {
    List<MonthlyBudget> findByUserIdAndBudgetMonthOrderByCategoryAsc(String userId, String budgetMonth);
    Optional<MonthlyBudget> findByUserIdAndCategoryAndBudgetMonth(String userId, String category, String budgetMonth);
    Optional<MonthlyBudget> findByIdAndUserId(String id, String userId);
}
