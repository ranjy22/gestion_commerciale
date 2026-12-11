package com.gestion.audit;

import com.gestion.common.dto.PageResponse;
import com.gestion.common.util.DateRange;
import com.gestion.common.util.Pages;
import com.gestion.security.SecurityUtils;
import com.gestion.security.UserPrincipal;
import jakarta.persistence.criteria.Predicate;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** Journal des opérations sensibles (traçabilité, RG10). */
@Service
@RequiredArgsConstructor
public class AuditService {

    private final AuditLogRepository repository;

    /** Enregistre l'action dans la transaction courante : si l'opération échoue, la trace est annulée avec elle. */
    @Transactional
    public void log(String action, String entityType, Long entityId, String details) {
        UserPrincipal user = SecurityUtils.currentUserOrNull();
        log(user != null ? user.getId() : null, user != null ? user.getUsername() : null,
                action, entityType, entityId, details);
    }

    @Transactional
    public void log(Long userId, String username, String action, String entityType, Long entityId, String details) {
        AuditLog entry = new AuditLog();
        entry.setUserId(userId);
        entry.setUsername(username);
        entry.setAction(action);
        entry.setEntityType(entityType);
        entry.setEntityId(entityId);
        entry.setDetails(details);
        entry.setIpAddress(currentIp());
        repository.save(entry);
    }

    @Transactional(readOnly = true)
    public PageResponse<AuditLogResponse> search(Long userId, String action, String entityType,
                                                 LocalDate from, LocalDate to, int page, int size) {
        LocalDateTime start = DateRange.startOrNull(from);
        LocalDateTime end = DateRange.endOrNull(to);
        Specification<AuditLog> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (userId != null) p.add(cb.equal(root.get("userId"), userId));
            if (action != null && !action.isBlank()) p.add(cb.equal(root.get("action"), action));
            if (entityType != null && !entityType.isBlank()) p.add(cb.equal(root.get("entityType"), entityType));
            if (start != null) p.add(cb.greaterThanOrEqualTo(root.get("createdAt"), start));
            if (end != null) p.add(cb.lessThan(root.get("createdAt"), end));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(repository.findAll(spec, Pages.of(page, size, Sort.by(Sort.Direction.DESC, "id"))),
                AuditLogResponse::from);
    }

    public static String currentIp() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            HttpServletRequest request = attrs.getRequest();
            String forwarded = request.getHeader("X-Forwarded-For");
            return forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : request.getRemoteAddr();
        }
        return null;
    }
}
