package com.paytrack.notification.config;

import org.springframework.amqp.core.*;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RabbitMQConfig {

    public static final String NOTIFICATION_EXCHANGE = "notification.exchange";
    public static final String PAYMENT_EXCHANGE = "payment.exchange";

    // Dedicated queues strictly owned by notification-service (no shared queue consumers)
    public static final String AUTH_REGISTERED_QUEUE = "notification.auth.registered.queue";
    public static final String AUTH_KYC_QUEUE = "notification.auth.kyc.queue";
    public static final String AUTH_SECURITY_QUEUE = "notification.auth.security.queue";
    public static final String PAYMENT_COMPLETED_QUEUE = "notification.payment.completed.queue";
    public static final String BUDGET_ALERT_QUEUE = "notification.budget.alert.queue";
    public static final String SPLIT_EVENTS_QUEUE = "notification.split.events.queue";

    @Bean
    public TopicExchange notificationExchange() {
        return new TopicExchange(NOTIFICATION_EXCHANGE, true, false);
    }

    @Bean
    public TopicExchange paymentExchange() {
        return new TopicExchange(PAYMENT_EXCHANGE, true, false);
    }

    @Bean public Queue notifAuthRegisteredQueue() { return new Queue(AUTH_REGISTERED_QUEUE, true); }
    @Bean public Queue notifAuthKycQueue() { return new Queue(AUTH_KYC_QUEUE, true); }
    @Bean public Queue notifAuthSecurityQueue() { return new Queue(AUTH_SECURITY_QUEUE, true); }
    @Bean public Queue notifPaymentCompletedQueue() { return new Queue(PAYMENT_COMPLETED_QUEUE, true); }
    @Bean public Queue notifBudgetAlertQueue() { return new Queue(BUDGET_ALERT_QUEUE, true); }
    @Bean public Queue notifSplitEventsQueue() { return new Queue(SPLIT_EVENTS_QUEUE, true); }

    @Bean
    public Binding notifAuthRegisteredBinding() {
        return BindingBuilder.bind(notifAuthRegisteredQueue()).to(notificationExchange()).with("user.registered");
    }

    @Bean
    public Binding notifAuthKycBinding() {
        return BindingBuilder.bind(notifAuthKycQueue()).to(notificationExchange()).with("kyc.#");
    }

    @Bean
    public Binding notifAuthSecurityBinding() {
        return BindingBuilder.bind(notifAuthSecurityQueue()).to(notificationExchange()).with("security.#");
    }

    @Bean
    public Binding notifAuthPasswordResetBinding() {
        return BindingBuilder.bind(notifAuthSecurityQueue()).to(notificationExchange()).with("password.reset");
    }

    @Bean
    public Binding notifPaymentCompletedBinding() {
        return BindingBuilder.bind(notifPaymentCompletedQueue()).to(paymentExchange()).with("payment.completed");
    }

    @Bean
    public Binding notifBudgetAlertBinding() {
        return BindingBuilder.bind(notifBudgetAlertQueue()).to(paymentExchange()).with("budget.alert");
    }

    @Bean
    public Binding notifSplitEventsBinding() {
        return BindingBuilder.bind(notifSplitEventsQueue()).to(paymentExchange()).with("split.#");
    }
}
