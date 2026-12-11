package com.gestion.user;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;

public final class UserDtos {

    private UserDtos() {
    }

    public record UserResponse(Long id, String username, String fullName, String email, String phone, String role,
                               boolean active, Set<String> permissions, LocalDateTime lastLoginAt,
                               LocalDateTime createdAt) {
        public static UserResponse from(User u) {
            return new UserResponse(u.getId(), u.getUsername(), u.getFullName(), u.getEmail(), u.getPhone(),
                    u.getRoleCode(), u.isActive(),
                    u.getPermissions().stream().map(Permission::getCode).collect(Collectors.toCollection(TreeSet::new)),
                    u.getLastLoginAt(), u.getCreatedAt());
        }
    }

    public record UserCreateRequest(
            @NotBlank(message = "L'identifiant est obligatoire")
            @Size(min = 3, max = 50)
            @Pattern(regexp = "^[a-zA-Z0-9._-]+$", message = "Identifiant : lettres, chiffres, . _ - uniquement")
            String username,
            @NotBlank @Size(min = 8, message = "Le mot de passe doit contenir au moins 8 caractères") String password,
            @NotBlank(message = "Le nom complet est obligatoire") @Size(max = 150) String fullName,
            @Email(message = "Email invalide") String email,
            @Size(max = 30) String phone,
            @Pattern(regexp = "ADMIN|VENDEUR|CAISSIER", message = "Rôle invalide") String role,
            Set<String> permissions) {
    }

    public record UserUpdateRequest(
            @NotBlank(message = "Le nom complet est obligatoire") @Size(max = 150) String fullName,
            @Email(message = "Email invalide") String email,
            @Size(max = 30) String phone,
            @Pattern(regexp = "ADMIN|VENDEUR|CAISSIER", message = "Rôle invalide") String role,
            Set<String> permissions) {
    }

    public record ResetPasswordRequest(
            @NotBlank @Size(min = 8, message = "Le mot de passe doit contenir au moins 8 caractères") String newPassword) {
    }

    public record PermissionResponse(Long id, String code, String libelle, String description) {
        public static PermissionResponse from(Permission p) {
            return new PermissionResponse(p.getId(), p.getCode(), p.getLibelle(), p.getDescription());
        }
    }
}
