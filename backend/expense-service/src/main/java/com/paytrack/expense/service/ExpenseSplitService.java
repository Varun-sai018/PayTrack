package com.paytrack.expense.service;

import com.paytrack.expense.UserContextHolder;
import com.paytrack.expense.client.UserDirectoryClient;
import com.paytrack.expense.config.RabbitMQConfig;
import com.paytrack.expense.dto.SplitDtos.*;
import com.paytrack.expense.entity.ExpenseSplit;
import com.paytrack.expense.entity.ExpenseSplitParticipant;
import com.paytrack.expense.exception.BusinessException;
import com.paytrack.expense.exception.ResourceNotFoundException;
import com.paytrack.expense.repository.ExpenseSplitParticipantRepository;
import com.paytrack.expense.repository.ExpenseSplitRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class ExpenseSplitService {

    private final ExpenseSplitRepository splitRepository;
    private final ExpenseSplitParticipantRepository participantRepository;
    private final UserDirectoryClient userDirectoryClient;

    @Autowired(required = false)
    private RabbitTemplate rabbitTemplate;

    @Transactional
    public SplitDto createSplit(CreateSplitRequest request) {
        String userId = requireUserId();
        UserDirectoryClient.UserSummary creator = userDirectoryClient.lookupByUserId(userId);
        if (creator.getUpiId() == null || creator.getUpiId().isBlank()) {
            throw new BusinessException("VALIDATION_ERROR", "Your account does not have an @paytrack UPI ID");
        }

        BigDecimal totalAmount = request.getTotalAmount().setScale(2, RoundingMode.HALF_UP);
        String category = request.getCategory() != null && !request.getCategory().isBlank()
                ? request.getCategory().trim().toUpperCase()
                : "OTHER";
        if (!CategoryEngine.VALID_CATEGORIES.contains(category)) {
            throw new BusinessException("VALIDATION_ERROR", "Invalid category: " + category);
        }

        List<ParticipantInput> inputs = request.getParticipants();
        boolean allAmountsProvided = inputs.stream().allMatch(p -> p.getAmount() != null);
        boolean anyAmountProvided = inputs.stream().anyMatch(p -> p.getAmount() != null);
        if (anyAmountProvided && !allAmountsProvided) {
            throw new BusinessException("VALIDATION_ERROR", "Provide share amounts for either all participants or leave all blank for equal split");
        }

        int divisor = request.isIncludeCreatorInEqualSplit() ? inputs.size() + 1 : inputs.size();
        BigDecimal equalShare = totalAmount.divide(BigDecimal.valueOf(divisor), 2, RoundingMode.HALF_UP);
        if (!allAmountsProvided && equalShare.compareTo(BigDecimal.ONE) < 0) {
            throw new BusinessException("VALIDATION_ERROR", "Equal share per person must be at least ₹1.00");
        }

        Set<String> seenUpis = new HashSet<>();
        List<ExpenseSplitParticipant> pendingParticipants = new ArrayList<>();
        BigDecimal customSum = BigDecimal.ZERO;

        for (ParticipantInput input : inputs) {
            String upi = input.getUpiId().trim().toLowerCase();
            if (!seenUpis.add(upi)) {
                throw new BusinessException("VALIDATION_ERROR", "Duplicate participant UPI ID: " + upi);
            }
            UserDirectoryClient.UserSummary participant = userDirectoryClient.lookupByUpi(upi);
            if (userId.equals(participant.getUserId())) {
                throw new BusinessException("VALIDATION_ERROR", "You cannot add yourself as an external split participant");
            }

            BigDecimal share = allAmountsProvided
                    ? input.getAmount().setScale(2, RoundingMode.HALF_UP)
                    : equalShare;
            if (share.compareTo(BigDecimal.ONE) < 0) {
                throw new BusinessException("VALIDATION_ERROR", "Each participant share must be at least ₹1.00");
            }
            customSum = customSum.add(share);

            pendingParticipants.add(ExpenseSplitParticipant.builder()
                    .participantUserId(participant.getUserId())
                    .participantUpiId(participant.getUpiId() != null ? participant.getUpiId() : upi)
                    .participantName(participant.displayName())
                    .shareAmount(share)
                    .status("PENDING")
                    .build());
        }

        if (customSum.compareTo(totalAmount) > 0) {
            throw new BusinessException("VALIDATION_ERROR", "Sum of participant shares cannot exceed total split amount");
        }

        ExpenseSplit split = splitRepository.save(ExpenseSplit.builder()
                .expenseId(request.getExpenseId())
                .creatorUserId(userId)
                .creatorUpiId(creator.getUpiId())
                .creatorName(creator.displayName())
                .title(request.getTitle().trim())
                .category(category)
                .totalAmount(totalAmount)
                .createdAt(LocalDateTime.now())
                .build());

        List<ExpenseSplitParticipant> savedParticipants = new ArrayList<>();
        for (ExpenseSplitParticipant p : pendingParticipants) {
            p.setSplitId(split.getId());
            savedParticipants.add(participantRepository.save(p));
        }

        publishSplitEvent("split.created", split, savedParticipants);
        log.info("Created expense split {} for creator {} with {} participant(s)", split.getId(), userId, savedParticipants.size());
        return toSplitDto(split, savedParticipants);
    }

    @Transactional(readOnly = true)
    public SplitOverviewResponse getSplits() {
        String userId = requireUserId();

        List<SplitDto> createdByMe = splitRepository.findByCreatorUserIdOrderByCreatedAtDesc(userId).stream()
                .map(split -> toSplitDto(split, participantRepository.findBySplitId(split.getId())))
                .toList();

        List<ExpenseSplitParticipant> shares = participantRepository.findByParticipantUserIdOrderByStatusAscSettledAtDesc(userId);
        Map<String, ExpenseSplit> splitCache = new HashMap<>();
        List<OwedShareDto> owedByMe = new ArrayList<>();

        for (ExpenseSplitParticipant share : shares) {
            ExpenseSplit split = splitCache.computeIfAbsent(
                    share.getSplitId(),
                    id -> splitRepository.findById(id).orElse(null)
            );
            if (split == null) continue;
            owedByMe.add(OwedShareDto.builder()
                    .shareId(share.getId())
                    .splitId(split.getId())
                    .title(split.getTitle())
                    .category(split.getCategory())
                    .totalAmount(split.getTotalAmount())
                    .shareAmount(share.getShareAmount())
                    .creatorUpiId(split.getCreatorUpiId())
                    .creatorName(split.getCreatorName())
                    .status(share.getStatus())
                    .settlementTxnRef(share.getSettlementTxnRef())
                    .settledAt(share.getSettledAt())
                    .createdAt(split.getCreatedAt())
                    .build());
        }

        return SplitOverviewResponse.builder()
                .createdByMe(createdByMe)
                .owedByMe(owedByMe)
                .build();
    }

    @Transactional
    public OwedShareDto settleShare(String shareId, SettleShareRequest request) {
        String userId = requireUserId();
        ExpenseSplitParticipant share = participantRepository.findById(shareId)
                .orElseThrow(() -> new ResourceNotFoundException("Split share not found: " + shareId));

        if (!userId.equals(share.getParticipantUserId())) {
            throw new BusinessException("FORBIDDEN", "Only the participant owing this share can settle it");
        }
        if ("PAID".equalsIgnoreCase(share.getStatus())) {
            throw new BusinessException("VALIDATION_ERROR", "This split share is already settled");
        }

        share.setStatus("PAID");
        share.setSettlementTxnRef(request.getTxnRef().trim());
        share.setSettledAt(LocalDateTime.now());
        participantRepository.save(share);

        ExpenseSplit split = splitRepository.findById(share.getSplitId())
                .orElseThrow(() -> new ResourceNotFoundException("Split not found: " + share.getSplitId()));

        publishSplitEvent("split.settled", split, List.of(share));
        return OwedShareDto.builder()
                .shareId(share.getId())
                .splitId(split.getId())
                .title(split.getTitle())
                .category(split.getCategory())
                .totalAmount(split.getTotalAmount())
                .shareAmount(share.getShareAmount())
                .creatorUpiId(split.getCreatorUpiId())
                .creatorName(split.getCreatorName())
                .status(share.getStatus())
                .settlementTxnRef(share.getSettlementTxnRef())
                .settledAt(share.getSettledAt())
                .createdAt(split.getCreatedAt())
                .build();
    }

    @Transactional
    public OwedShareDto declineShare(String shareId) {
        String userId = requireUserId();
        ExpenseSplitParticipant share = participantRepository.findById(shareId)
                .orElseThrow(() -> new ResourceNotFoundException("Split share not found: " + shareId));

        if (!userId.equals(share.getParticipantUserId())) {
            throw new BusinessException("FORBIDDEN", "Only the participant owing this share can decline it");
        }
        if (!"PENDING".equalsIgnoreCase(share.getStatus())) {
            throw new BusinessException("VALIDATION_ERROR", "Only pending shares can be declined");
        }

        share.setStatus("DECLINED");
        share.setSettledAt(LocalDateTime.now());
        participantRepository.save(share);

        ExpenseSplit split = splitRepository.findById(share.getSplitId())
                .orElseThrow(() -> new ResourceNotFoundException("Split not found: " + share.getSplitId()));

        return OwedShareDto.builder()
                .shareId(share.getId())
                .splitId(split.getId())
                .title(split.getTitle())
                .category(split.getCategory())
                .totalAmount(split.getTotalAmount())
                .shareAmount(share.getShareAmount())
                .creatorUpiId(split.getCreatorUpiId())
                .creatorName(split.getCreatorName())
                .status(share.getStatus())
                .settlementTxnRef(share.getSettlementTxnRef())
                .settledAt(share.getSettledAt())
                .createdAt(split.getCreatedAt())
                .build();
    }

    private void publishSplitEvent(String routingKey, ExpenseSplit split, List<ExpenseSplitParticipant> participants) {
        if (rabbitTemplate == null) return;
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("splitId", split.getId());
            payload.put("title", split.getTitle());
            payload.put("creatorUserId", split.getCreatorUserId());
            payload.put("creatorUpiId", split.getCreatorUpiId());
            payload.put("totalAmount", split.getTotalAmount());
            payload.put("participants", participants.stream().map(p -> Map.of(
                    "userId", p.getParticipantUserId(),
                    "upiId", p.getParticipantUpiId(),
                    "shareAmount", p.getShareAmount(),
                    "txnRef", p.getSettlementTxnRef() != null ? p.getSettlementTxnRef() : ""
            )).toList());
            rabbitTemplate.convertAndSend(RabbitMQConfig.PAYMENT_EXCHANGE, routingKey, payload);
        } catch (Exception ex) {
            log.warn("Could not publish {} event for split {}: {}", routingKey, split.getId(), ex.getMessage());
        }
    }

    private SplitDto toSplitDto(ExpenseSplit split, List<ExpenseSplitParticipant> participants) {
        return SplitDto.builder()
                .id(split.getId())
                .expenseId(split.getExpenseId())
                .creatorUserId(split.getCreatorUserId())
                .creatorUpiId(split.getCreatorUpiId())
                .creatorName(split.getCreatorName())
                .title(split.getTitle())
                .category(split.getCategory())
                .totalAmount(split.getTotalAmount())
                .createdAt(split.getCreatedAt())
                .participants(participants.stream().map(p -> ParticipantShareDto.builder()
                        .id(p.getId())
                        .splitId(p.getSplitId())
                        .participantUserId(p.getParticipantUserId())
                        .participantUpiId(p.getParticipantUpiId())
                        .participantName(p.getParticipantName())
                        .shareAmount(p.getShareAmount())
                        .status(p.getStatus())
                        .settlementTxnRef(p.getSettlementTxnRef())
                        .settledAt(p.getSettledAt())
                        .build()).toList())
                .build();
    }

    private String requireUserId() {
        String userId = UserContextHolder.getUserId();
        if (userId == null || userId.isBlank()) {
            throw new BusinessException("UNAUTHORIZED", "User identity missing");
        }
        return userId;
    }
}
