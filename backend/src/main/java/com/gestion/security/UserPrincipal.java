package com.gestion.security;

import com.gestion.user.Permission;
import com.gestion.user.Role;
import com.gestion.user.User;
import lombok.Getter;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/** Utilisateur authentifié : rôle (ROLE_ADMIN / ROLE_VENDEUR) + permissions détaillées (PERM_xxx). */
@Getter
public class UserPrincipal implements UserDetails {

    private final Long id;
    private final String username;
    private final String password;
    private final String fullName;
    private final String role;
    private final Set<String> permissions;
    private final boolean active;

    public UserPrincipal(User user) {
        this.id = user.getId();
        this.username = user.getUsername();
        this.password = user.getPasswordHash();
        this.fullName = user.getFullName();
        this.role = user.getRoleCode();
        this.permissions = user.getPermissions().stream().map(Permission::getCode).collect(Collectors.toSet());
        this.active = user.isActive() && !user.isDeleted();
    }

    public boolean isAdmin() {
        return Role.ADMIN.equals(role);
    }

    /** La caisse est tenue par l'administrateur (le vendeur ne fait que prendre les commandes). */
    public boolean canUseCashDesk() {
        return isAdmin();
    }

    /** L'administrateur possède implicitement toutes les permissions. */
    public boolean hasPermission(String code) {
        return isAdmin() || permissions.contains(code);
    }

    /** Permissions réellement applicables (affichage des menus côté React). */
    public java.util.Set<String> getEffectivePermissions() {
        return new java.util.TreeSet<>(permissions);
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        List<GrantedAuthority> authorities = new ArrayList<>();
        authorities.add(new SimpleGrantedAuthority("ROLE_" + role));
        permissions.forEach(p -> authorities.add(new SimpleGrantedAuthority("PERM_" + p)));
        return authorities;
    }

    @Override
    public boolean isEnabled() {
        return active;
    }

    @Override
    public boolean isAccountNonLocked() {
        return true;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }
}
