package com.paytrack.expense.repository;

import com.paytrack.expense.entity.ExpenseSplitParticipant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ExpenseSplitParticipantRepository extends JpaRepository<ExpenseSplitParticipant, String> {
    List<ExpenseSplitParticipant> findBySplitId(String splitId);
    List<ExpenseSplitParticipant> findByParticipantUserIdOrderByStatusAscSettledAtDesc(String participantUserId);
}
