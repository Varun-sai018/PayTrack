package com.paytrack.wallet.listener;

import com.paytrack.wallet.event.UserRegisteredEvent;
import com.paytrack.wallet.service.WalletService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitHandler;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

@Component
@RabbitListener(queues = "welcome.queue")
@RequiredArgsConstructor
@Slf4j
public class UserRegisteredEventListener {

    private final WalletService walletService;

    @RabbitHandler
    public void handleUserRegistered(UserRegisteredEvent event) {
        log.info("Received user.registered event for userId: {}", event.getUserId());

        try {
            walletService.getOrCreateWallet(event.getUserId());
            log.info("Wallet ensured in INR for user: {}", event.getUserId());
        } catch (Exception e) {
            log.warn("Wallet initialization skipped for user={}: {}", event.getUserId(), e.getMessage());
        }
    }
}
