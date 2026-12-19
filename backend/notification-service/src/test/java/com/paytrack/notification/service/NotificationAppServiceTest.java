package com.paytrack.notification.service;

import com.paytrack.notification.UserContextHolder;
import com.paytrack.notification.dto.NotificationDtos.PreferencesDto;
import com.paytrack.notification.entity.Notification;
import com.paytrack.notification.entity.NotificationPreference;
import com.paytrack.notification.repository.NotificationPreferenceRepository;
import com.paytrack.notification.repository.NotificationRepository;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;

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

    @Test
    void handleBudgetAlert_shouldSaveNotificationAndSendEmailAt85Percent() throws Exception {
        JavaMailSender mailSender = mock(JavaMailSender.class);
        MimeMessage mimeMessage = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);
        ReflectionTestUtils.setField(service, "mailSender", mailSender);
        ReflectionTestUtils.setField(service, "mailFrom", "sender@example.com");
        ReflectionTestUtils.setField(service, "frontendUrl", "https://pay-track-sandy.vercel.app");

        when(preferenceRepository.findById("sender-1"))
                .thenReturn(Optional.of(NotificationPreference.builder()
                        .userId("sender-1")
                        .email("varun@example.com")
                        .budgetAlerts(true)
                        .budgetEmailAlerts(true)
                        .build()));

        service.handleBudgetAlert(Map.of(
                "budgetId", "b-1",
                "userId", "sender-1",
                "category", "FOOD",
                "month", "2026-12",
                "alertLevel", "WARNING",
                "spentAmount", new BigDecimal("850.00"),
                "limitAmount", new BigDecimal("1000.00"),
                "percentUsed", 85.0,
                "thresholdPercent", 85
        ));

        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationRepository).save(captor.capture());
        assertThat(captor.getValue().getTitle()).contains("85%+ Budget Warning: FOOD");
        verify(mailSender).send(mimeMessage);
        assertThat(mimeMessage.getSubject()).contains("FOOD spending reached 85.0%");
        assertThat(mimeMessage.getAllRecipients()[0].toString()).contains("varun@example.com");
    }

    @Test
    void handleBudgetAlert_shouldSkipEmailWhenBudgetEmailAlertsDisabled() {
        JavaMailSender mailSender = mock(JavaMailSender.class);
        ReflectionTestUtils.setField(service, "mailSender", mailSender);
        ReflectionTestUtils.setField(service, "mailFrom", "sender@example.com");

        when(preferenceRepository.findById("sender-1"))
                .thenReturn(Optional.of(NotificationPreference.builder()
                        .userId("sender-1")
                        .email("varun@example.com")
                        .budgetAlerts(true)
                        .budgetEmailAlerts(false)
                        .build()));

        service.handleBudgetAlert(Map.of(
                "budgetId", "b-1",
                "userId", "sender-1",
                "category", "FOOD",
                "alertLevel", "WARNING",
                "spentAmount", 850,
                "limitAmount", 1000,
                "percentUsed", 85.0,
                "thresholdPercent", 85
        ));

        verify(notificationRepository).save(any(Notification.class));
        verify(mailSender, never()).send(any(MimeMessage.class));
    }
}
