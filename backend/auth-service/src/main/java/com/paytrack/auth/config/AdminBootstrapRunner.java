package com.paytrack.auth.config;

import com.paytrack.auth.entity.User;
import com.paytrack.auth.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Component
@RequiredArgsConstructor
@Slf4j
public class AdminBootstrapRunner implements CommandLineRunner {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${paytrack.admin.email:${ADMIN_EMAIL:admin@paytrack.com}}")
    private String adminEmail;

    @Value("${paytrack.admin.password:${PAYTRACK_ADMIN_PASSWORD:${ADMIN_PASSWORD:PayTrackAdmin@2026}}}")
    private String adminPassword;

    @Override
    @Transactional
    public void run(String... args) {
        bootstrapAdmin();
    }

    public void bootstrapAdmin() {
        String normalizedEmail = (adminEmail != null && !adminEmail.isBlank())
                ? adminEmail.trim().toLowerCase()
                : "admin@paytrack.com";
        if (adminPassword == null || adminPassword.isBlank()) {
            log.warn("Admin bootstrap skipped for {}: configured admin password is blank", normalizedEmail);
            return;
        }

        User admin = userRepository.findByEmail(normalizedEmail).orElse(null);
        if (admin == null) {
            String upiId = userRepository.existsByUpiId("system.admin@paytrack")
                    ? "system.admin." + UUID.randomUUID().toString().substring(0, 6) + "@paytrack"
                    : "system.admin@paytrack";
            admin = User.builder()
                    .userId(UUID.randomUUID().toString())
                    .email(normalizedEmail)
                    .password(passwordEncoder.encode(adminPassword))
                    .fullName("System Administrator")
                    .role("ROLE_ADMIN")
                    .upiId(upiId)
                    .kycStatus(User.KycStatus.APPROVED)
                    .accountStatus(User.AccountStatus.ACTIVE)
                    .active(true)
                    .build();
            userRepository.save(admin);
            log.info("Bootstrapped default admin account for {} (ROLE_ADMIN)", normalizedEmail);
            return;
        }

        boolean changed = false;
        if (!"ROLE_ADMIN".equals(admin.getRole())) {
            admin.setRole("ROLE_ADMIN");
            changed = true;
        }
        if (admin.getKycStatus() != User.KycStatus.APPROVED) {
            admin.setKycStatus(User.KycStatus.APPROVED);
            changed = true;
        }
        if (admin.getAccountStatus() != User.AccountStatus.ACTIVE || !admin.isActive()) {
            admin.setAccountStatus(User.AccountStatus.ACTIVE);
            admin.setActive(true);
            changed = true;
        }
        if (admin.getPassword() == null || !passwordEncoder.matches(adminPassword, admin.getPassword())) {
            admin.setPassword(passwordEncoder.encode(adminPassword));
            changed = true;
        }

        if (changed) {
            userRepository.save(admin);
            log.info("Synchronized bootstrap admin account state for {} (ROLE_ADMIN)", normalizedEmail);
        } else {
            log.info("Bootstrap admin account {} already up to date", normalizedEmail);
        }
    }
}
