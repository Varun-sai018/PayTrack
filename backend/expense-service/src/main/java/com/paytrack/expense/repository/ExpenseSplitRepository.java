package com.paytrack.expense.repository;

import com.paytrack.expense.entity.ExpenseSplit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ExpenseSplitRepository extends JpaRepository<ExpenseSplit, String> {
    List<ExpenseSplit> findByCreatorUserIdOrderByCreatedAtDesc(String creatorUserId);
}
