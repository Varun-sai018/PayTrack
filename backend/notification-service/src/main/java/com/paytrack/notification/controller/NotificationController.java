package com.paytrack.notification.controller;

import com.paytrack.notification.dto.ApiResponse;
import com.paytrack.notification.dto.NotificationDtos.*;
import com.paytrack.notification.service.NotificationAppService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationAppService notificationService;

    @GetMapping
    public ResponseEntity<ApiResponse<NotificationFeedResponse>> getNotifications(
            @RequestParam(defaultValue = "25") int limit) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.getMyNotifications(limit),
                "Notifications retrieved"));
    }

    @PutMapping("/{id}/read")
    public ResponseEntity<ApiResponse<NotificationDto>> markRead(@PathVariable String id) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.markRead(id),
                "Notification marked as read"));
    }

    @PutMapping("/read-all")
    public ResponseEntity<ApiResponse<Integer>> markAllRead() {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.markAllRead(),
                "All notifications marked as read"));
    }

    @GetMapping("/preferences")
    public ResponseEntity<ApiResponse<PreferencesDto>> getPreferences() {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.getMyPreferences(),
                "Notification preferences retrieved"));
    }

    @PutMapping("/preferences")
    public ResponseEntity<ApiResponse<PreferencesDto>> updatePreferences(
            @Valid @RequestBody PreferencesDto request) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.updateMyPreferences(request),
                "Notification preferences updated"));
    }
}
