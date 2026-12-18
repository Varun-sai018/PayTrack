package com.paytrack.auth.config;

import com.paytrack.auth.entity.User;
import com.paytrack.auth.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AdminBootstrapRunnerTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @InjectMocks
    private AdminBootstrapRunner runner;

    @Test
    void bootstrapAdmin_createsAdminWhenAbsent() {
        ReflectionTestUtils.setField(runner, "adminEmail", "admin@paytrack.com");
        ReflectionTestUtils.setField(runner, "adminPassword", "PayTrackAdmin@2026");

        when(userRepository.findByEmail("admin@paytrack.com")).thenReturn(Optional.empty());
        when(userRepository.existsByUpiId("system.admin@paytrack")).thenReturn(false);
        when(passwordEncoder.encode("PayTrackAdmin@2026")).thenReturn("hashed-admin-pw");

        runner.run();

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        User saved = captor.getValue();
        assertThat(saved.getEmail()).isEqualTo("admin@paytrack.com");
        assertThat(saved.getRole()).isEqualTo("ROLE_ADMIN");
        assertThat(saved.getKycStatus()).isEqualTo(User.KycStatus.APPROVED);
        assertThat(saved.isActive()).isTrue();
        assertThat(saved.getPassword()).isEqualTo("hashed-admin-pw");
    }

    @Test
    void bootstrapAdmin_isIdempotentWhenPasswordAlreadyMatches() {
        ReflectionTestUtils.setField(runner, "adminEmail", "admin@paytrack.com");
        ReflectionTestUtils.setField(runner, "adminPassword", "PayTrackAdmin@2026");

        User existing = User.builder()
                .userId("admin-id")
                .email("admin@paytrack.com")
                .password("hashed-admin-pw")
                .fullName("System Administrator")
                .role("ROLE_ADMIN")
                .kycStatus(User.KycStatus.APPROVED)
                .accountStatus(User.AccountStatus.ACTIVE)
                .active(true)
                .build();

        when(userRepository.findByEmail("admin@paytrack.com")).thenReturn(Optional.of(existing));
        when(passwordEncoder.matches("PayTrackAdmin@2026", "hashed-admin-pw")).thenReturn(true);

        runner.run();

        verify(userRepository, never()).save(any());
    }
}
