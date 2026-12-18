package com.paytrack.expense.client;

import com.paytrack.expense.dto.ApiResponse;
import com.paytrack.expense.exception.BusinessException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestTemplate;

@Component
public class HttpUserDirectoryClient implements UserDirectoryClient {

    private final RestTemplate restTemplate;
    private final String internalApiKey;

    public HttpUserDirectoryClient(
            @Qualifier("expenseLoadBalancedRestTemplate") RestTemplate restTemplate,
            @Value("${internal.api.key:paytrack-internal-api-key-2026}") String internalApiKey) {
        this.restTemplate = restTemplate;
        this.internalApiKey = internalApiKey;
    }

    @Override
    public UserSummary lookupByUpi(String upiId) {
        return fetchUser("http://auth-service/internal/auth/users/by-upi/" + upiId, "User not found with UPI ID: " + upiId);
    }

    @Override
    public UserSummary lookupByUserId(String userId) {
        return fetchUser("http://auth-service/internal/auth/users/" + userId, "User not found: " + userId);
    }

    private UserSummary fetchUser(String url, String notFoundMessage) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Internal-Key", internalApiKey);
        try {
            ResponseEntity<ApiResponse<UserSummary>> resp = restTemplate.exchange(
                    url,
                    HttpMethod.GET,
                    new HttpEntity<>(headers),
                    new ParameterizedTypeReference<>() {}
            );
            ApiResponse<UserSummary> body = resp.getBody();
            if (body != null && body.isSuccess() && body.getData() != null) {
                return body.getData();
            }
            throw new BusinessException("NOT_FOUND", notFoundMessage);
        } catch (HttpClientErrorException.NotFound ex) {
            throw new BusinessException("NOT_FOUND", notFoundMessage);
        } catch (BusinessException be) {
            throw be;
        } catch (Exception ex) {
            throw new BusinessException("SERVICE_UNAVAILABLE", "Auth service unavailable: " + ex.getMessage());
        }
    }

    @Configuration
    public static class RestConfig {
        @Bean(name = "expenseLoadBalancedRestTemplate")
        @LoadBalanced
        public RestTemplate expenseLoadBalancedRestTemplate() {
            return new RestTemplate();
        }
    }
}
