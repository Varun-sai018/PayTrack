package com.paytrack.auth.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
public class UserContextFilter extends OncePerRequestFilter {

    private static final String USER_ID_HEADER = "X-User-Id";
    private static final String USER_ROLE_HEADER = "X-User-Role";
    private static final String USER_ROLES_HEADER = "X-User-Roles";
    private static final String GATEWAY_SECRET_HEADER = "X-Gateway-Secret";

    private final String expectedGatewaySecret;
    private final String expectedInternalKey;

    public UserContextFilter() {
        this.expectedGatewaySecret = "paytrack-internal-gateway-secret-2026";
        this.expectedInternalKey = "paytrack-internal-api-key-2026";
    }

    public UserContextFilter(String expectedInternalKey) {
        this.expectedGatewaySecret = "paytrack-internal-gateway-secret-2026";
        this.expectedInternalKey = expectedInternalKey;
    }

    public UserContextFilter(String expectedGatewaySecret, String expectedInternalKey) {
        this.expectedGatewaySecret = expectedGatewaySecret;
        this.expectedInternalKey = expectedInternalKey;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String path = request.getRequestURI();

        if (isPublicObservabilityPath(path)) {
            filterChain.doFilter(request, response);
            return;
        }

        if (path.startsWith("/internal/")) {
            String internalKey = request.getHeader("X-Internal-Key");
            if (expectedInternalKey != null && !expectedInternalKey.isBlank()) {
                if (internalKey == null || !expectedInternalKey.equals(internalKey)) {
                    writeJsonError(response, HttpServletResponse.SC_FORBIDDEN, "Missing or invalid internal API key");
                    return;
                }
            }
            filterChain.doFilter(request, response);
            return;
        }

        if (expectedGatewaySecret != null && !expectedGatewaySecret.isBlank()) {
            String gatewaySecret = request.getHeader(GATEWAY_SECRET_HEADER);
            if (gatewaySecret == null || !expectedGatewaySecret.equals(gatewaySecret)) {
                log.warn("Blocked direct access attempt to {}: missing or invalid X-Gateway-Secret", path);
                writeJsonError(response, HttpServletResponse.SC_UNAUTHORIZED,
                        "Direct access forbidden. Requests must come via API Gateway.");
                return;
            }
        }

        String userId = request.getHeader(USER_ID_HEADER);
        if (userId != null && !userId.isBlank()) {
            request.setAttribute("X-User-Id", userId);
        }

        String roleHeader = request.getHeader(USER_ROLE_HEADER);
        if (roleHeader == null || roleHeader.isBlank()) {
            roleHeader = request.getHeader(USER_ROLES_HEADER);
        }

        if (roleHeader != null && !roleHeader.isBlank()) {
            List<GrantedAuthority> authorities = Arrays.stream(roleHeader.split(","))
                    .map(String::trim)
                    .filter(r -> !r.isEmpty())
                    .map(r -> r.startsWith("ROLE_") ? r : "ROLE_" + r)
                    .map(SimpleGrantedAuthority::new)
                    .collect(Collectors.toList());

            if (!authorities.isEmpty()) {
                UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                        userId != null && !userId.isBlank() ? userId : "gateway-user",
                        null,
                        authorities
                );
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
        }

        try {
            filterChain.doFilter(request, response);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private boolean isPublicObservabilityPath(String path) {
        return path.startsWith("/actuator")
                || path.startsWith("/v3/api-docs")
                || path.startsWith("/swagger-ui")
                || path.equals("/swagger-ui.html");
    }

    private void writeJsonError(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write("{\"success\":false,\"message\":\"" + message + "\"}");
    }
}
