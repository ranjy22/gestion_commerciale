package com.gestion.auth;

import com.gestion.security.UserPrincipal;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.Set;

public final class AuthDtos {

    private AuthDtos() {
    }

    public record LoginRequest(@NotBlank(message = "L'identifiant est obligatoire") String username,
                               @NotBlank(message = "Le mot de passe est obligatoire") String password) {
    }

    public record MeResponse(Long id, String username, String fullName, String role, Set<String> permissions) {
        public static MeResponse from(UserPrincipal p) {
            return new MeResponse(p.getId(), p.getUsername(), p.getFullName(), p.getRole(), p.getEffectivePermissions());
        }
    }

    public record LoginResponse(String token, String tokenType, long expiresIn, MeResponse user) {
    }

    public record ChangePasswordRequest(@NotBlank String currentPassword,
                                        @NotBlank @Size(min = 8, message = "Le mot de passe doit contenir au moins 8 caractères")
                                        String newPassword) {
    }

    public record LoginHistoryResponse(Long id, Long userId, String username, boolean success, String message,
                                       String ipAddress, String userAgent, LocalDateTime createdAt) {
        public static LoginHistoryResponse from(LoginHistory h) {
            return new LoginHistoryResponse(h.getId(), h.getUserId(), h.getUsername(), h.isSuccess(), h.getMessage(),
                    h.getIpAddress(), h.getUserAgent(), h.getCreatedAt());
        }
    }
}
