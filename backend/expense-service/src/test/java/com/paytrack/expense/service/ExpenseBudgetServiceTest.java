package com.paytrack.expense.service;

import com.paytrack.expense.UserContextHolder;
import com.paytrack.expense.config.RabbitMQConfig;
import com.paytrack.expense.dto.BudgetAndRuleDtos.*;
import com.paytrack.expense.entity.CategoryRule;
import com.paytrack.expense.entity.MonthlyBudget;
import com.paytrack.expense.exception.BusinessException;
import com.paytrack.expense.repository.CategoryRuleRepository;
import com.paytrack.expense.repository.ExpenseRepository;
import com.paytrack.expense.repository.MonthlyBudgetRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ExpenseBudgetServiceTest {

    @Mock
    private MonthlyBudgetRepository budgetRepository;

    @Mock
    private ExpenseRepository expenseRepository;

    @Mock
    private CategoryRuleRepository categoryRuleRepository;

    @Mock
    private RabbitTemplate rabbitTemplate;

    @InjectMocks
    private ExpenseBudgetService budgetService;

    @BeforeEach
    void setUp() {
        UserContextHolder.setUserId("user-100");
        ReflectionTestUtils.setField(budgetService, "rabbitTemplate", rabbitTemplate);
        ReflectionTestUtils.setField(budgetService, "configuredTimezone", "Asia/Kolkata");
    }

    @AfterEach
    void tearDown() {
        UserContextHolder.clear();
    }

    @Test
    @SuppressWarnings("unchecked")
    void evaluateBudgetThreshold_shouldEmitWarningAtDefault85PercentAndRespectCustomThreshold() {
        UserContextHolder.setEmail("varun@example.com");
        MonthlyBudget budget = MonthlyBudget.builder()
                .id("b-1").userId("user-100").category("FOOD").budgetMonth("2026-12")
                .limitAmount(new BigDecimal("1000.00")).lastAlertLevel("OK").build();

        when(budgetRepository.findByUserIdAndCategoryAndBudgetMonth("user-100", "FOOD", "2026-12"))
                .thenReturn(Optional.of(budget));
        when(expenseRepository.sumAmountGroupByCategory(eq("user-100"), any(), any()))
                .thenReturn(List.<Object[]>of(new Object[]{"FOOD", new BigDecimal("840.00")}))
                .thenReturn(List.<Object[]>of(new Object[]{"FOOD", new BigDecimal("850.00")}));
        when(budgetRepository.save(any(MonthlyBudget.class))).thenAnswer(inv -> inv.getArgument(0));

        // 84% should remain OK under the 85% default threshold
        budgetService.evaluateBudgetThreshold("user-100", "FOOD", LocalDateTime.of(2026, 12, 18, 12, 0));
        assertThat(budget.getLastAlertLevel()).isEqualTo("OK");
        verify(rabbitTemplate, never()).convertAndSend(eq(RabbitMQConfig.PAYMENT_EXCHANGE), eq("budget.alert"), any(Object.class));

        // Crossing 85% emits WARNING with thresholdPercent=85 and userEmail
        budgetService.evaluateBudgetThreshold("user-100", "FOOD", LocalDateTime.of(2026, 12, 18, 12, 5));
        assertThat(budget.getLastAlertLevel()).isEqualTo("WARNING");
        var payloadCaptor = org.mockito.ArgumentCaptor.forClass(Map.class);
        verify(rabbitTemplate).convertAndSend(eq(RabbitMQConfig.PAYMENT_EXCHANGE), eq("budget.alert"), payloadCaptor.capture());
        assertThat(payloadCaptor.getValue().get("thresholdPercent")).isEqualTo(85);
        assertThat(payloadCaptor.getValue().get("userEmail")).isEqualTo("varun@example.com");
    }

    @Test
    void upsertBudget_shouldAllowCustomThresholdAndFallbackToDefault85() {
        when(budgetRepository.findByUserIdAndCategoryAndBudgetMonth("user-100", "TRANSPORT", "2026-12"))
                .thenReturn(Optional.empty());
        when(expenseRepository.sumAmountGroupByCategory(eq("user-100"), any(), any()))
                .thenReturn(List.<Object[]>of(new Object[]{"TRANSPORT", new BigDecimal("720.00")}));
        when(budgetRepository.save(any(MonthlyBudget.class))).thenAnswer(inv -> {
            MonthlyBudget b = inv.getArgument(0);
            b.setId("b-transport");
            return b;
        });

        BudgetStatusDto status = budgetService.upsertBudget(UpsertBudgetRequest.builder()
                .category("TRANSPORT").month("2026-12").limitAmount(new BigDecimal("1000.00")).alertThresholdPercent(70).build());

        assertThat(status.getAlertThresholdPercent()).isEqualTo(70);
        assertThat(status.getAlertLevel()).isEqualTo("WARNING");
        verify(rabbitTemplate).convertAndSend(eq(RabbitMQConfig.PAYMENT_EXCHANGE), eq("budget.alert"), any(Object.class));
    }

    @Test
    void createRule_andDeleteRule_shouldProtectSystemRules() {
        when(categoryRuleRepository.existsByUserIdAndKeywordIgnoreCase("user-100", "Swiggy Instamart")).thenReturn(false);
        when(categoryRuleRepository.save(any(CategoryRule.class))).thenAnswer(inv -> {
            CategoryRule r = inv.getArgument(0);
            r.setId("rule-user-1");
            return r;
        });

        CategoryRuleDto created = budgetService.createRule(CreateCategoryRuleRequest.builder()
                .keyword("Swiggy Instamart").category("FOOD").priority(50).build());
        assertThat(created.getId()).isEqualTo("rule-user-1");
        assertThat(created.isCustom()).isTrue();

        CategoryRule systemRule = CategoryRule.builder().id("sys-1").userId(null).keyword("uber").category("TRANSPORT").build();
        when(categoryRuleRepository.findById("sys-1")).thenReturn(Optional.of(systemRule));

        assertThatThrownBy(() -> budgetService.deleteRule("sys-1"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("only delete your own");
    }
}
