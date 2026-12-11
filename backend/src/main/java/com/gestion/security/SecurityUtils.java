package com.gestion.security;

import com.gestion.common.exception.ForbiddenOperationException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

public final class SecurityUtils {

    private SecurityUtils() {
    }

    public static UserPrincipal currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof UserPrincipal principal) {
            return principal;
        }
        throw new ForbiddenOperationException("Utilisateur non authentifié");
    }

    public static UserPrincipal currentUserOrNull() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getPrincipal() instanceof UserPrincipal p ? p : null;
    }

    /** Vérifie une permission métier côté serveur (les contrôles React ne suffisent pas). */
    public static void requirePermission(String code, String message) {
        if (!currentUser().hasPermission(code)) {
            throw new ForbiddenOperationException(message);
        }
    }
}
