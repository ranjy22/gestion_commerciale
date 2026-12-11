package com.gestion.user;

import com.gestion.audit.AuditService;
import com.gestion.auth.AuthDtos.LoginHistoryResponse;
import com.gestion.auth.LoginHistoryRepository;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.BusinessException;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.Pages;
import com.gestion.security.SecurityUtils;
import com.gestion.user.UserDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Gestion des comptes : réservée à l'administrateur (RG01, contrôlé dans UserController). */
@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PermissionRepository permissionRepository;
    private final LoginHistoryRepository loginHistoryRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    @Transactional(readOnly = true)
    public List<UserResponse> findAll() {
        return userRepository.findByDeletedFalseOrderByFullNameAsc().stream().map(UserResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public UserResponse findById(Long id) {
        return UserResponse.from(get(id));
    }

    @Transactional
    public UserResponse create(UserCreateRequest req) {
        if (userRepository.existsByUsernameIgnoreCase(req.username().trim())) {
            throw new BusinessException(HttpStatus.CONFLICT, "Cet identifiant est déjà utilisé");
        }
        String roleCode = req.role() == null ? Role.VENDEUR : req.role();
        User user = new User();
        user.setUsername(req.username().trim().toLowerCase());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setFullName(req.fullName().trim());
        user.setEmail(blankToNull(req.email()));
        user.setPhone(blankToNull(req.phone()));
        user.setRoles(new HashSet<>(Set.of(role(roleCode))));
        Set<String> perms = req.permissions() != null ? req.permissions()
                : (Role.VENDEUR.equals(roleCode) ? PermissionCodes.VENDEUR_DEFAULTS : Set.of());
        user.setPermissions(permissions(roleCode, perms));
        userRepository.save(user);
        auditService.log("CREATION_UTILISATEUR", "USER", user.getId(),
                "Compte " + user.getUsername() + " (" + roleCode + ")");
        return UserResponse.from(user);
    }

    @Transactional
    public UserResponse update(Long id, UserUpdateRequest req) {
        User user = get(id);
        String newRole = req.role() == null ? user.getRoleCode() : req.role();
        if (user.isAdmin() && !Role.ADMIN.equals(newRole)) {
            ensureNotLastAdmin(user, "Impossible de retirer le rôle administrateur au dernier administrateur actif");
        }
        user.setFullName(req.fullName().trim());
        user.setEmail(blankToNull(req.email()));
        user.setPhone(blankToNull(req.phone()));
        user.setRoles(new HashSet<>(Set.of(role(newRole))));
        if (req.permissions() != null || Role.ADMIN.equals(newRole)) {
            user.setPermissions(permissions(newRole, req.permissions() == null ? Set.of() : req.permissions()));
        }
        auditService.log("MODIFICATION_UTILISATEUR", "USER", id,
                "Rôle " + newRole + ", permissions " + req.permissions());
        return UserResponse.from(user);
    }

    @Transactional
    public UserResponse setActive(Long id, boolean active) {
        User user = get(id);
        if (!active) {
            if (user.getId().equals(SecurityUtils.currentUser().getId())) {
                throw new BusinessException("Vous ne pouvez pas désactiver votre propre compte");
            }
            if (user.isAdmin()) {
                ensureNotLastAdmin(user, "Impossible de désactiver le dernier administrateur actif");
            }
        }
        user.setActive(active);
        auditService.log(active ? "ACTIVATION_UTILISATEUR" : "DESACTIVATION_UTILISATEUR", "USER", id,
                user.getUsername());
        return UserResponse.from(user);
    }

    /** Suppression logique : le compte reste lié à ses ventes (RG07). */
    @Transactional
    public void delete(Long id) {
        User user = get(id);
        if (user.getId().equals(SecurityUtils.currentUser().getId())) {
            throw new BusinessException("Vous ne pouvez pas supprimer votre propre compte");
        }
        if (user.isAdmin()) {
            ensureNotLastAdmin(user, "Impossible de supprimer le dernier administrateur actif");
        }
        user.setDeleted(true);
        user.setActive(false);
        auditService.log("SUPPRESSION_UTILISATEUR", "USER", id, user.getUsername());
    }

    @Transactional
    public void resetPassword(Long id, ResetPasswordRequest req) {
        User user = get(id);
        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        auditService.log("REINITIALISATION_MOT_DE_PASSE", "USER", id, user.getUsername());
    }

    @Transactional(readOnly = true)
    public List<PermissionResponse> allPermissions() {
        return permissionRepository.findAll(Sort.by("id")).stream().map(PermissionResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public PageResponse<LoginHistoryResponse> loginHistory(Long userId, int page, int size) {
        var pageable = Pages.of(page, size, Sort.by(Sort.Direction.DESC, "id"));
        var result = userId == null ? loginHistoryRepository.findAll(pageable)
                : loginHistoryRepository.findByUserId(userId, pageable);
        return PageResponse.of(result, LoginHistoryResponse::from);
    }

    private User get(Long id) {
        return userRepository.findById(id).filter(u -> !u.isDeleted())
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur", id));
    }

    private Role role(String code) {
        return roleRepository.findByCode(code).orElseThrow(() -> new BusinessException("Rôle inconnu : " + code));
    }

    /** L'administrateur a implicitement toutes les permissions : on ne stocke rien pour lui. */
    private Set<Permission> permissions(String roleCode, Set<String> codes) {
        if (Role.ADMIN.equals(roleCode) || codes.isEmpty()) {
            return new HashSet<>();
        }
        List<Permission> found = permissionRepository.findByCodeIn(codes);
        if (found.size() != codes.size()) {
            throw new BusinessException("Une ou plusieurs permissions sont inconnues");
        }
        return new HashSet<>(found);
    }

    private void ensureNotLastAdmin(User user, String message) {
        if (user.isActive() && userRepository.countActiveAdmins() <= 1) {
            throw new BusinessException(message);
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
