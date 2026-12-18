package com.paytrack.expense.service;

import com.paytrack.expense.UserContextHolder;
import com.paytrack.expense.client.UserDirectoryClient;
import com.paytrack.expense.dto.SplitDtos.*;
import com.paytrack.expense.entity.ExpenseSplit;
import com.paytrack.expense.entity.ExpenseSplitParticipant;
import com.paytrack.expense.exception.BusinessException;
import com.paytrack.expense.repository.ExpenseSplitParticipantRepository;
import com.paytrack.expense.repository.ExpenseSplitRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ExpenseSplitServiceTest {

    @Mock
    private ExpenseSplitRepository splitRepository;

    @Mock
    private ExpenseSplitParticipantRepository participantRepository;

    @Mock
    private UserDirectoryClient userDirectoryClient;

    @InjectMocks
    private ExpenseSplitService splitService;

    @BeforeEach
    void setUp() {
        UserContextHolder.setUserId("creator-1");
    }

    @AfterEach
    void tearDown() {
        UserContextHolder.clear();
    }

    @Test
    void createSplit_shouldDivideEquallyIncludingCreatorAndLookupParticipants() {
        when(userDirectoryClient.lookupByUserId("creator-1")).thenReturn(UserDirectoryClient.UserSummary.builder()
                .userId("creator-1").upiId("alice.sharma@paytrack").maskedName("A*** S***").build());
        when(userDirectoryClient.lookupByUpi("bob.verma@paytrack")).thenReturn(UserDirectoryClient.UserSummary.builder()
                .userId("user-2").upiId("bob.verma@paytrack").maskedName("B*** V***").build());
        when(splitRepository.save(any(ExpenseSplit.class))).thenAnswer(inv -> {
            ExpenseSplit s = inv.getArgument(0);
            s.setId("split-1");
            return s;
        });
        when(participantRepository.save(any(ExpenseSplitParticipant.class))).thenAnswer(inv -> {
            ExpenseSplitParticipant p = inv.getArgument(0);
            p.setId("share-1");
            return p;
        });

        CreateSplitRequest req = CreateSplitRequest.builder()
                .title("Dinner Pizza")
                .totalAmount(new BigDecimal("600.00"))
                .category("FOOD")
                .participants(List.of(ParticipantInput.builder().upiId("bob.verma@paytrack").build()))
                .includeCreatorInEqualSplit(true)
                .build();

        SplitDto result = splitService.createSplit(req);
        assertThat(result.getId()).isEqualTo("split-1");
        assertThat(result.getParticipants()).hasSize(1);
        assertThat(result.getParticipants().get(0).getShareAmount()).isEqualByComparingTo("300.00");
        assertThat(result.getParticipants().get(0).getStatus()).isEqualTo("PENDING");
    }

    @Test
    void settleShare_shouldRejectWrongUserAndMarkPaidForParticipant() {
        ExpenseSplit split = ExpenseSplit.builder()
                .id("split-1").creatorUserId("creator-1").creatorUpiId("alice.sharma@paytrack")
                .creatorName("Alice").title("Cab").category("TRANSPORT").totalAmount(new BigDecimal("400.00")).build();
        ExpenseSplitParticipant share = ExpenseSplitParticipant.builder()
                .id("share-1").splitId("split-1").participantUserId("user-2")
                .participantUpiId("bob.verma@paytrack").participantName("Bob")
                .shareAmount(new BigDecimal("200.00")).status("PENDING").build();

        when(participantRepository.findById("share-1")).thenReturn(Optional.of(share));

        // Creator cannot settle someone else's owed share
        assertThatThrownBy(() -> splitService.settleShare("share-1", new SettleShareRequest("TXN1")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("Only the participant");

        // Participant settles with TXN ref
        UserContextHolder.setUserId("user-2");
        when(splitRepository.findById("split-1")).thenReturn(Optional.of(split));
        when(participantRepository.save(any(ExpenseSplitParticipant.class))).thenAnswer(inv -> inv.getArgument(0));

        OwedShareDto settled = splitService.settleShare("share-1", new SettleShareRequest("TXN20261218ABC"));
        assertThat(settled.getStatus()).isEqualTo("PAID");
        assertThat(settled.getSettlementTxnRef()).isEqualTo("TXN20261218ABC");
    }
}
