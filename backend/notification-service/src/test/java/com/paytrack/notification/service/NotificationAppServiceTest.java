package com.paytrack.notification.service;

import com.paytrack.notification.UserContextHolder;
import com.paytrack.notification.dto.NotificationDtos.PreferencesDto;
import com.paytrack.notification.entity.Notification;
import com.paytrack.notification.entity.NotificationPreference;
import com.paytrack.notification.repository.NotificationPreferenceRepository;
import com.paytrack.notification.repository.NotificationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NotificationAppServiceTest {

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private NotificationPreferenceRepository preferenceRepository;

    @InjectMocks
    private NotificationAppService service;

    @BeforeEach
    void setUp() {
        UserContextHolder.setUserId("sender-1");
    }

    @AfterEach
    void tearDown() {
        UserContextHolder.clear();
    }

    @Test
    void handlePaymentCompleted_shouldNotifySenderAndReceiverRespectingPrefs() {
        when(preferenceRepository.findById("sender-1"))
                .thenReturn(Optional.of(NotificationPreference.builder().userId("sender-1").transactionAlerts(true).build()));
        when(preferenceRepository.findById("receiver-2"))
                .thenReturn(Optional.of(NotificationPreference.builder().userId("receiver-2").transactionAlerts(true).build()));

        service.handlePaymentCompleted(Map.of(
                "txnRef", "TXN001",
                "userId", "sender-1",
                "receiverUserId", "receiver-2",
                "senderUpiId", "sender@paytrack",
                "receiverUpiId", "receiver@paytrack",
                "type", "P2P",
                "amount", new BigDecimal("250.00"),
                "note", "Dinner"
        ));

        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationRepository, times(2)).save(captor.capture());
        List<Notification> saved = captor.getAllValues();
        assertThat(saved).extracting(Notification::getUserId).containsExactly("sender-1", "receiver-2");
        assertThat(saved.get(0).getTitle()).contains("250.00");
        assertThat(saved.get(1).getTitle()).contains("Money Received");
    }

    @Test
    void handleBudgetAlert_shouldRespectDisabledPreference() {
        when(preferenceRepository.findById("sender-1"))
                .thenReturn(Optional.of(NotificationPreference.builder().userId("sender-1").budgetAlerts(false).build()));

        service.handleBudgetAlert(Map.of(
                "budgetId", "b-1",
                "userId", "sender-1",
                "category", "FOOD",
                "alertLevel", "WARNING",
                "spentAmount", 850,
                "limitAmount", 1000
        ));

        verify(notificationRepository, never()).save(any());
    }

    @Test
    void updateMyPreferences_shouldPersistToRepository() {
        when(preferenceRepository.findById("sender-1")).thenReturn(Optional.empty());
        when(preferenceRepository.save(any(NotificationPreference.class))).thenAnswer(inv -> inv.getArgument(0));

        PreferencesDto updated = service.updateMyPreferences(PreferencesDto.builder()
                .transactionAlerts(false)
                .budgetAlerts(true)
                .splitAlerts(true)
                .securityAlerts(true)
                .currency("USD")
                .build());

        assertThat(updated.isTransactionAlerts()).isFalse();
        assertThat(updated.getCurrency()).isEqualTo("USD");
    }
}
