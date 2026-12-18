package com.paytrack.expense.service;

import com.paytrack.expense.entity.CategoryRule;
import com.paytrack.expense.repository.CategoryRuleRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

@Component
@RequiredArgsConstructor
@Slf4j
public class CategoryEngine {

    private final CategoryRuleRepository categoryRuleRepository;

    public static final Set<String> VALID_CATEGORIES = Set.of(
            "FOOD", "TRANSPORT", "HOUSING", "ENTERTAINMENT", "UTILITIES",
            "HEALTHCARE", "SHOPPING", "EDUCATION", "OTHER"
    );

    public record ResolvedCategory(String category, String categorySource) {}

    public ResolvedCategory resolveCategory(String requestedCategory, String note, String txnType) {
        return resolveCategory(null, requestedCategory, note, txnType);
    }

    public ResolvedCategory resolveCategory(String userId, String requestedCategory, String note, String txnType) {
        // Priority 1: Explicit user selection
        if (requestedCategory != null && !requestedCategory.trim().isEmpty()) {
            String upper = requestedCategory.trim().toUpperCase();
            if (VALID_CATEGORIES.contains(upper)) {
                log.info("Resolved category via USER request: {}", upper);
                return new ResolvedCategory(upper, "USER");
            }
        }

        // Priority 2: User custom NOTE keyword rules
        if (userId != null && !userId.isBlank() && note != null && !note.trim().isEmpty()) {
            String lowerNote = note.toLowerCase();
            List<CategoryRule> customRules = categoryRuleRepository.findByUserIdAndMatchOnOrderByPriorityDesc(userId, "NOTE");
            if (customRules != null) {
                for (CategoryRule rule : customRules) {
                    if (rule.getKeyword() != null && lowerNote.contains(rule.getKeyword().toLowerCase())) {
                        log.info("Resolved category via custom USER rule '{}': {}", rule.getKeyword(), rule.getCategory());
                        return new ResolvedCategory(rule.getCategory(), "RULE");
                    }
                }
            }
        }

        // Priority 3: Transaction type rules (RECHARGE / BILL -> UTILITIES)
        if ("RECHARGE".equalsIgnoreCase(txnType) || "BILL".equalsIgnoreCase(txnType)) {
            log.info("Resolved category via TXN_TYPE {}: UTILITIES", txnType);
            return new ResolvedCategory("UTILITIES", "RULE");
        }

        // Priority 4: Built-in system NOTE keyword rules
        if (note != null && !note.trim().isEmpty()) {
            String lowerNote = note.toLowerCase();
            List<CategoryRule> noteRules = categoryRuleRepository.findByMatchOnOrderByPriorityDesc("NOTE");
            if (noteRules != null) {
                for (CategoryRule rule : noteRules) {
                    if (rule.getUserId() == null && rule.getKeyword() != null && lowerNote.contains(rule.getKeyword().toLowerCase())) {
                        log.info("Resolved category via NOTE keyword '{}': {}", rule.getKeyword(), rule.getCategory());
                        return new ResolvedCategory(rule.getCategory(), "RULE");
                    }
                }
            }
        }

        // Priority 5: Fallback default
        log.info("Resolved category via DEFAULT fallback: OTHER");
        return new ResolvedCategory("OTHER", "DEFAULT");
    }
}
