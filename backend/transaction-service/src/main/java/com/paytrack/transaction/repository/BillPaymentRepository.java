package com.paytrack.transaction.repository;

import com.paytrack.transaction.entity.BillPayment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface BillPaymentRepository extends JpaRepository<BillPayment, String> {
    Optional<BillPayment> findByTxnId(Long txnId);
}
