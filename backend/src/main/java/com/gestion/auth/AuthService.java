package com.gestion.auth;

import com.gestion.audit.AuditService;
import com.gestion.auth.AuthDtos.ChangePasswordRequest;
import com.gestion.auth.AuthDtos.LoginRequest;
import com.gestion.auth.AuthDtos.LoginResponse;
import com.gestion.auth.AuthDtos.MeResponse;
import com.gestion.common.exception.BusinessException;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.security.JwtService;
import com.gestion.security.SecurityUtils;
import com.gestion.security.UserPrincipal;
import com.gestion.user.User;
import com.gestion.user.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final LoginHistoryRepository loginHistoryRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    /** Pas de transaction englobante : l'échec de connexion doit rester enregistré dans l'historique. */
    public LoginResponse login(LoginRequest request, HttpServletRequest http) {
        String username = request.username().trim();
        try {
            Authentication auth = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(username, request.password()));
            UserPrincipal principal = (UserPrincipal) auth.getPrincipal();
            userRepository.findById(principal.getId()).ifPresent(u -> {
                u.setLastLoginAt(LocalDateTime.now());
                userRepository.save(u);
            });
            recordLogin(principal.getId(), principal.getUsername(), true, "Connexion réussie", http);
            return new LoginResponse(jwtService.generateToken(principal), "Bearer",
                    jwtService.getExpirationSeconds(), MeResponse.from(principal));
        } catch (AuthenticationException e) {
            Long userId = userRepository.findByUsernameIgnoreCaseAndDeletedFalse(username).map(User::getId).orElse(null);
            recordLogin(userId, username, false, e.getClass().getSimpleName(), http);
            throw e;
        }
    }

    public void logout() {
        UserPrincipal user = SecurityUtils.currentUser();
        auditService.log(user.getId(), user.getUsername(), "DECONNEXION", "USER", user.getId(), null);
    }

    @Transactional
    public void changePassword(ChangePasswordRequest request) {
        UserPrincipal current = SecurityUtils.currentUser();
        User user = userRepository.findById(current.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur", current.getId()));
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new BusinessException("Le mot de passe actuel est incorrect");
        }
        if (request.currentPassword().equals(request.newPassword())) {
            throw new BusinessException("Le nouveau mot de passe doit être différent de l'ancien");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        auditService.log("CHANGEMENT_MOT_DE_PASSE", "USER", user.getId(), null);
    }

    private void recordLogin(Long userId, String username, boolean success, String message, HttpServletRequest http) {
        LoginHistory h = new LoginHistory();
        h.setUserId(userId);
        h.setUsername(username.length() > 50 ? username.substring(0, 50) : username);
        h.setSuccess(success);
        h.setMessage(message);
        h.setIpAddress(AuditService.currentIp());
        String ua = http.getHeader("User-Agent");
        h.setUserAgent(ua != null && ua.length() > 255 ? ua.substring(0, 255) : ua);
        loginHistoryRepository.save(h);
    }
}
