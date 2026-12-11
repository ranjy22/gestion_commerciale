package com.gestion.audit;

import java.time.LocalDateTime;

public record AuditLogResponse(Long id, Long userId, String username, String action, String entityType,
                               Long entityId, String details, String ipAddress, LocalDateTime createdAt) {

    public static AuditLogResponse from(AuditLog a) {
        return new AuditLogResponse(a.getId(), a.getUserId(), a.getUsername(), a.getAction(), a.getEntityType(),
                a.getEntityId(), a.getDetails(), a.getIpAddress(), a.getCreatedAt());
    }
}
