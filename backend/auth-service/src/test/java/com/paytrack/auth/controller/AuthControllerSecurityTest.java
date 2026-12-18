package com.paytrack.auth.controller;

import com.paytrack.auth.AuthController;
import com.paytrack.auth.AuthService;
import com.paytrack.auth.dto.UserDto;
import com.paytrack.auth.exception.GlobalExceptionHandler;
import com.paytrack.auth.filter.UserContextFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class AuthControllerSecurityTest {

    private static final String GATEWAY_SECRET = "test-gateway-secret";
    private static final String INTERNAL_KEY = "test-internal-key";

    @Mock
    private AuthService authService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        AuthController controller = new AuthController(authService);
        UserContextFilter filter = new UserContextFilter(GATEWAY_SECRET, INTERNAL_KEY);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .addFilters(filter)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void directCallWithoutGatewaySecret_shouldReturn401() throws Exception {
        mockMvc.perform(get("/api/auth/me").header("X-User-Id", "u-1"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void adminEndpointWithCustomerRole_shouldReturn403() throws Exception {
        mockMvc.perform(get("/api/auth/admin/users")
                        .header("X-Gateway-Secret", GATEWAY_SECRET)
                        .header("X-User-Id", "u-1")
                        .header("X-User-Role", "ROLE_CUSTOMER"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void adminEndpointWithAdminRole_shouldSucceed() throws Exception {
        when(authService.getAllUsers(anyInt(), anyInt())).thenReturn(List.of());

        mockMvc.perform(get("/api/auth/admin/users")
                        .header("X-Gateway-Secret", GATEWAY_SECRET)
                        .header("X-User-Id", "admin-1")
                        .header("X-User-Role", "ROLE_ADMIN"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void loginWithBadCredentials_shouldReturn401() throws Exception {
        when(authService.login(any())).thenThrow(new BadCredentialsException("Bad credentials"));

        mockMvc.perform(post("/api/auth/login")
                        .header("X-Gateway-Secret", GATEWAY_SECRET)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\",\"password\":\"wrong\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Invalid email or password"));
    }

    @Test
    void profilePasswordDeleteAndForgotPasswordEndpoints_shouldReturn200() throws Exception {
        when(authService.updateProfile(any(), any())).thenReturn(UserDto.builder().userId("u-1").fullName("New Name").build());

        mockMvc.perform(put("/api/auth/profile")
                        .header("X-Gateway-Secret", GATEWAY_SECRET)
                        .header("X-User-Id", "u-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"New Name\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.fullName").value("New Name"));

        mockMvc.perform(put("/api/auth/password")
                        .header("X-Gateway-Secret", GATEWAY_SECRET)
                        .header("X-User-Id", "u-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"OldPass123\",\"newPassword\":\"NewPass123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        mockMvc.perform(delete("/api/auth/account")
                        .header("X-Gateway-Secret", GATEWAY_SECRET)
                        .header("X-User-Id", "u-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        mockMvc.perform(post("/api/auth/forgot-password")
                        .header("X-Gateway-Secret", GATEWAY_SECRET)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.com\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        when(authService.setMpin(any(), any())).thenReturn(UserDto.builder().userId("u-1").hasMpin(true).build());
        mockMvc.perform(put("/api/auth/mpin")
                        .header("X-Gateway-Secret", GATEWAY_SECRET)
                        .header("X-User-Id", "u-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"OldPass123\",\"mpin\":\"4826\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasMpin").value(true));
    }
}
