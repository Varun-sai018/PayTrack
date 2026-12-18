package com.paytrack.gateway.exception;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.paytrack.gateway.dto.ErrorResponseDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.web.reactive.error.ErrorWebExceptionHandler;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;
import reactor.netty.channel.AbortedException;

import java.io.IOException;
import java.nio.channels.ClosedChannelException;
import java.time.LocalDateTime;

@Component
@Order(-1)
@RequiredArgsConstructor
@Slf4j
public class GatewayExceptionHandler implements ErrorWebExceptionHandler {

    private final ObjectMapper objectMapper;

    @Override
    public Mono<Void> handle(ServerWebExchange exchange, Throwable ex) {
        if (exchange.getResponse().isCommitted()) {
            log.debug("Response already committed for {} ({}): {}",
                    exchange.getRequest().getPath().value(), ex.getClass().getSimpleName(), ex.getMessage());
            return Mono.empty();
        }
        if (isClientDisconnect(ex)) {
            log.debug("Client disconnected cleanly on {}: {}", exchange.getRequest().getPath().value(), ex.getMessage());
            return exchange.getResponse().setComplete();
        }

        log.error("Exception in Gateway: {} - {}", ex.getClass().getName(), ex.getMessage(), ex);

        HttpStatus status = HttpStatus.INTERNAL_SERVER_ERROR;

        if (ex instanceof UnauthorizedException) {
            status = HttpStatus.UNAUTHORIZED;
        } else if (ex instanceof ForbiddenException) {
            status = HttpStatus.FORBIDDEN;
        } else if (ex instanceof ServiceUnavailableException) {
            status = HttpStatus.SERVICE_UNAVAILABLE;
        }

        ErrorResponseDto response = ErrorResponseDto.builder()
                .success(false)
                .timestamp(LocalDateTime.now())
                .status(status.value())
                .error(status.getReasonPhrase())
                .message(ex.getMessage())
                .path(exchange.getRequest().getPath().value())
                .build();

        exchange.getResponse().setStatusCode(status);
        exchange.getResponse().getHeaders().setContentType(MediaType.APPLICATION_JSON);

        try {
            byte[] bytes = objectMapper.writeValueAsBytes(response);
            return exchange.getResponse().writeWith(
                    Mono.just(exchange.getResponse().bufferFactory().wrap(bytes)));
        } catch (Exception e) {
            return Mono.error(e);
        }
    }

    private boolean isClientDisconnect(Throwable ex) {
        Throwable cursor = ex;
        while (cursor != null) {
            if (cursor instanceof AbortedException || cursor instanceof ClosedChannelException) {
                return true;
            }
            if (cursor instanceof IOException io && io.getMessage() != null) {
                String lower = io.getMessage().toLowerCase();
                if (lower.contains("connection reset") || lower.contains("broken pipe")
                        || lower.contains("prematurely closed")) {
                    return true;
                }
            }
            cursor = cursor.getCause();
        }
        return false;
    }
}