package com.paytrack.expense.service;

import com.paytrack.expense.UserContextHolder;
import com.paytrack.expense.config.RabbitMQConfig;
import com.paytrack.expense.dto.BudgetAndRuleDtos.*;
import com.paytrack.expense.entity.CategoryRule;
import com.paytrack.expense.entity.MonthlyBudget;
import com.paytrack.expense.exception.BusinessException;
import com.paytrack.expense.exception.ResourceNotFoundException;
import com.paytrack.expense.repository.CategoryRuleRepository;
import com.paytrack.expense.repository.ExpenseRepository;
import com.paytrack.expense.repository.MonthlyBudgetRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class ExpenseBudgetService {

    public static final int DEFAULT_ALERT_THRESHOLD_PERCENT = 85;

    private final MonthlyBudgetRepository budgetRepository;
    private final ExpenseRepository expenseRepository;
    private final CategoryRuleRepository categoryRuleRepository;

    @Autowired(required = false)
    private RabbitTemplate rabbitTemplate;

    @Value("${paytrack.timezone:Asia/Kolkata}")
    private String configuredTimezone = "Asia/Kolkata";

    private ZoneId resolveZone() {
        try {
            return ZoneId.of(configuredTimezone != null && !configuredTimezone.isBlank() ? configuredTimezone : "Asia/Kolkata");
        } catch (Exception ex) {
            return ZoneId.of("Asia/Kolkata");
        }
    }

    private YearMonth parseMonth(String monthStr) {
        if (monthStr == null || monthStr.trim().isEmpty()) {
            return YearMonth.now(resolveZone());
        }
        try {
            return YearMonth.parse(monthStr.trim());
        } catch (Exception ex) {
            throw new BusinessException("VALIDATION_ERROR", "Invalid month format. Expected yyyy-MM");
        }
    }

    private String validateCategory(String rawCategory) {
        String cat = rawCategory != null ? rawCategory.trim().toUpperCase() : "";
        if (!CategoryEngine.VALID_CATEGORIES.contains(cat)) {
            throw new BusinessException("VALIDATION_ERROR", "Invalid category: " + rawCategory);
        }
        return cat;
    }

    private String requireUserId() {
        String userId = UserContextHolder.getUserId();
        if (userId == null || userId.isBlank()) {
            throw new BusinessException("UNAUTHORIZED", "User identity missing");
        }
        return userId;
    }

    @Transactional
    public BudgetStatusDto upsertBudget(UpsertBudgetRequest request) {
        String userId = requireUserId();
        String category = validateCategory(request.getCategory());
        YearMonth ym = parseMonth(request.getMonth());
        String monthStr = ym.toString();
        BigDecimal limit = request.getLimitAmount().setScale(2, RoundingMode.HALF_UP);

        MonthlyBudget budget = budgetRepository.findByUserIdAndCategoryAndBudgetMonth(userId, category, monthStr)
                .orElseGet(() -> MonthlyBudget.builder()
                        .userId(userId)
                        .category(category)
                        .budgetMonth(monthStr)
                        .alertThresholdPercent(DEFAULT_ALERT_THRESHOLD_PERCENT)
                        .lastAlertLevel("OK")
                        .build());

        int threshold = resolveRequestedThreshold(request.getAlertThresholdPercent(), budget.getAlertThresholdPercent());
        budget.setLimitAmount(limit);
        budget.setAlertThresholdPercent(threshold);
        BigDecimal spent = computeCategorySpent(userId, category, ym);
        double pct = computePercent(spent, limit);
        String newLevel = computeAlertLevel(pct, threshold);
        String previousLevel = budget.getLastAlertLevel();
        budget.setLastAlertLevel(newLevel);
        MonthlyBudget saved = budgetRepository.save(budget);

        if (severityRank(newLevel) > severityRank(previousLevel)) {
            publishBudgetAlert(saved, spent, pct, newLevel);
        }

        return toBudgetDto(saved, spent, pct, newLevel);
    }

    @Transactional(readOnly = true)
    public List<BudgetStatusDto> getBudgets(String monthStr) {
        String userId = requireUserId();
        YearMonth ym = parseMonth(monthStr);

        LocalDateTime start = ym.atDay(1).atStartOfDay();
        LocalDateTime end = ym.atEndOfMonth().atTime(23, 59, 59, 999999999);
        Map<String, BigDecimal> spentMap = new HashMap<>();
        List<Object[]> grouped = expenseRepository.sumAmountGroupByCategory(userId, start, end);
        if (grouped != null) {
            for (Object[] row : grouped) {
                if (row[0] != null && row[1] != null) {
                    spentMap.put(row[0].toString(), new BigDecimal(row[1].toString()));
                }
            }
        }

        return budgetRepository.findByUserIdAndBudgetMonthOrderByCategoryAsc(userId, ym.toString()).stream()
                .map(b -> {
                    BigDecimal spent = spentMap.getOrDefault(b.getCategory(), BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
                    double pct = computePercent(spent, b.getLimitAmount());
                    int threshold = resolveThreshold(b);
                    return toBudgetDto(b, spent, pct, computeAlertLevel(pct, threshold));
                })
                .toList();
    }

    @Transactional
    public void deleteBudget(String id) {
        String userId = requireUserId();
        MonthlyBudget budget = budgetRepository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Monthly budget not found: " + id));
        budgetRepository.delete(budget);
    }

    @Transactional
    public void evaluateBudgetThreshold(String userId, String category, LocalDateTime timestamp) {
        if (userId == null || category == null) return;
        YearMonth ym = timestamp != null ? YearMonth.from(timestamp) : YearMonth.now(resolveZone());
        Optional<MonthlyBudget> opt = budgetRepository.findByUserIdAndCategoryAndBudgetMonth(userId, category, ym.toString());
        if (opt.isEmpty()) return;

        MonthlyBudget budget = opt.get();
        BigDecimal spent = computeCategorySpent(userId, category, ym);
        double pct = computePercent(spent, budget.getLimitAmount());
        int threshold = resolveThreshold(budget);
        String newLevel = computeAlertLevel(pct, threshold);
        String oldLevel = budget.getLastAlertLevel();

        if (!Objects.equals(oldLevel, newLevel)) {
            budget.setLastAlertLevel(newLevel);
            budgetRepository.save(budget);
        }
        if (severityRank(newLevel) > severityRank(oldLevel)) {
            publishBudgetAlert(budget, spent, pct, newLevel);
        }
    }

    @Transactional(readOnly = true)
    public CategoryRulesResponse getRules() {
        String userId = requireUserId();
        List<CategoryRuleDto> customRules = categoryRuleRepository.findByUserIdOrderByPriorityDescCreatedAtDesc(userId).stream()
                .map(r -> toRuleDto(r, true))
                .toList();
        List<CategoryRuleDto> systemRules = categoryRuleRepository.findByUserIdIsNullOrderByPriorityDesc().stream()
                .map(r -> toRuleDto(r, false))
                .toList();
        return CategoryRulesResponse.builder()
                .customRules(customRules)
                .systemRules(systemRules)
                .build();
    }

    @Transactional
    public CategoryRuleDto createRule(CreateCategoryRuleRequest request) {
        String userId = requireUserId();
        String keyword = request.getKeyword() != null ? request.getKeyword().trim() : "";
        if (keyword.isEmpty() || keyword.length() > 80) {
            throw new BusinessException("VALIDATION_ERROR", "Keyword must be between 1 and 80 characters");
        }
        String category = validateCategory(request.getCategory());
        if (categoryRuleRepository.existsByUserIdAndKeywordIgnoreCase(userId, keyword)) {
            throw new BusinessException("CONFLICT", "You already have a rule for keyword: " + keyword);
        }
        int priority = request.getPriority() != null ? Math.min(Math.max(request.getPriority(), 1), 100) : 20;

        CategoryRule rule = categoryRuleRepository.save(CategoryRule.builder()
                .userId(userId)
                .keyword(keyword)
                .category(category)
                .matchOn("NOTE")
                .priority(priority)
                .build());
        return toRuleDto(rule, true);
    }

    @Transactional
    public void deleteRule(String id) {
        String userId = requireUserId();
        CategoryRule rule = categoryRuleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Category rule not found: " + id));
        if (rule.getUserId() == null || !userId.equals(rule.getUserId())) {
            throw new BusinessException("FORBIDDEN", "You can only delete your own custom categorization rules");
        }
        categoryRuleRepository.delete(rule);
    }

    private BigDecimal computeCategorySpent(String userId, String category, YearMonth ym) {
        LocalDateTime start = ym.atDay(1).atStartOfDay();
        LocalDateTime end = ym.atEndOfMonth().atTime(23, 59, 59, 999999999);
        List<Object[]> rows = expenseRepository.sumAmountGroupByCategory(userId, start, end);
        if (rows == null) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        for (Object[] row : rows) {
            if (row[0] != null && category.equalsIgnoreCase(row[0].toString()) && row[1] != null) {
                return new BigDecimal(row[1].toString()).setScale(2, RoundingMode.HALF_UP);
            }
        }
        return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }

    private double computePercent(BigDecimal spent, BigDecimal limit) {
        if (limit == null || limit.compareTo(BigDecimal.ZERO) <= 0) return 0.0;
        return spent.multiply(BigDecimal.valueOf(100))
                .divide(limit, 1, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private int resolveRequestedThreshold(Integer requested, Integer existing) {
        if (requested != null) {
            if (requested < 1 || requested > 99) {
                throw new BusinessException("VALIDATION_ERROR", "Alert threshold must be between 1 and 99");
            }
            return requested;
        }
        return (existing != null && existing >= 1 && existing <= 99) ? existing : DEFAULT_ALERT_THRESHOLD_PERCENT;
    }

    private int resolveThreshold(MonthlyBudget budget) {
        Integer configured = budget.getAlertThresholdPercent();
        return (configured != null && configured >= 1 && configured <= 99)
                ? configured
                : DEFAULT_ALERT_THRESHOLD_PERCENT;
    }

    private String computeAlertLevel(double percentUsed, int warningThresholdPercent) {
        if (percentUsed >= 100.0) return "EXCEEDED";
        if (percentUsed >= warningThresholdPercent) return "WARNING";
        return "OK";
    }

    private int severityRank(String level) {
        if ("EXCEEDED".equalsIgnoreCase(level)) return 2;
        if ("WARNING".equalsIgnoreCase(level)) return 1;
        return 0;
    }

    private void publishBudgetAlert(MonthlyBudget budget, BigDecimal spent, double pct, String level) {
        if (rabbitTemplate == null) return;
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("budgetId", budget.getId());
            payload.put("userId", budget.getUserId());
            String userEmail = UserContextHolder.getEmail();
            if (userEmail != null && !userEmail.isBlank()) {
                payload.put("userEmail", userEmail.trim());
            }
            payload.put("category", budget.getCategory());
            payload.put("month", budget.getBudgetMonth());
            payload.put("limitAmount", budget.getLimitAmount());
            payload.put("spentAmount", spent);
            payload.put("percentUsed", pct);
            payload.put("thresholdPercent", resolveThreshold(budget));
            payload.put("alertLevel", level);
            rabbitTemplate.convertAndSend(RabbitMQConfig.PAYMENT_EXCHANGE, "budget.alert", payload);
        } catch (Exception ex) {
            log.warn("Could not publish budget.alert for user {}: {}", budget.getUserId(), ex.getMessage());
        }
    }

    private BudgetStatusDto toBudgetDto(MonthlyBudget budget, BigDecimal spent, double pct, String level) {
        BigDecimal remaining = budget.getLimitAmount().subtract(spent).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
        return BudgetStatusDto.builder()
                .id(budget.getId())
                .category(budget.getCategory())
                .month(budget.getBudgetMonth())
                .limitAmount(budget.getLimitAmount())
                .spentAmount(spent)
                .remainingAmount(remaining)
                .percentUsed(pct)
                .alertThresholdPercent(resolveThreshold(budget))
                .alertLevel(level)
                .build();
    }

    private CategoryRuleDto toRuleDto(CategoryRule rule, boolean custom) {
        return CategoryRuleDto.builder()
                .id(rule.getId())
                .keyword(rule.getKeyword())
                .category(rule.getCategory())
                .matchOn(rule.getMatchOn())
                .priority(rule.getPriority())
                .custom(custom)
                .build();
    }
}
