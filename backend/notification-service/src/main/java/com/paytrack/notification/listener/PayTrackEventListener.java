package com.paytrack.notification.listener;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.paytrack.notification.config.RabbitMQConfig;
import com.paytrack.notification.service.NotificationAppService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.Map;

@Component
@RequiredArgsConstructor
@Slf4j
public class PayTrackEventListener {

    private final NotificationAppService notificationService;
    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @RabbitListener(queues = RabbitMQConfig.AUTH_REGISTERED_QUEUE)
    public void onUserRegistered(Message message) {
        notificationService.handleUserRegistered(parsePayload(message));
    }

    @RabbitListener(queues = RabbitMQConfig.AUTH_KYC_QUEUE)
    public void onKycEvent(Message message) {
        notificationService.handleKycEvent(parsePayload(message));
    }

    @RabbitListener(queues = RabbitMQConfig.AUTH_SECURITY_QUEUE)
    public void onSecurityEvent(Message message) {
        String routingKey = message.getMessageProperties().getReceivedRoutingKey();
        notificationService.handleSecurityEvent(routingKey, parsePayload(message));
    }

    @RabbitListener(queues = RabbitMQConfig.PAYMENT_COMPLETED_QUEUE)
    public void onPaymentCompleted(Message message) {
        notificationService.handlePaymentCompleted(parsePayload(message));
    }

    @RabbitListener(queues = RabbitMQConfig.BUDGET_ALERT_QUEUE)
    public void onBudgetAlert(Message message) {
        notificationService.handleBudgetAlert(parsePayload(message));
    }

    @RabbitListener(queues = RabbitMQConfig.SPLIT_EVENTS_QUEUE)
    public void onSplitEvent(Message message) {
        String routingKey = message.getMessageProperties().getReceivedRoutingKey();
        notificationService.handleSplitEvent(routingKey, parsePayload(message));
    }

    private Map<String, Object> parsePayload(Message message) {
        try {
            return objectMapper.readValue(message.getBody(), new TypeReference<>() {});
        } catch (Exception ex) {
            String raw = new String(message.getBody(), StandardCharsets.UTF_8);
            log.warn("Failed to parse RabbitMQ JSON message ({}): {}", ex.getMessage(), raw);
            return Map.of();
        }
    }
}
