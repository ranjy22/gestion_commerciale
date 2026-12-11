package com.gestion.customer;

import com.gestion.audit.AuditService;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.Pages;
import com.gestion.customer.CustomerDtos.CustomerRequest;
import com.gestion.customer.CustomerDtos.CustomerResponse;
import com.gestion.customer.CustomerDtos.CustomerSummary;
import com.gestion.security.SecurityUtils;
import com.gestion.security.UserPrincipal;
import com.gestion.user.PermissionCodes;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class CustomerService {

    private final CustomerRepository repository;
    private final AuditService auditService;
    private final JdbcTemplate jdbcTemplate;

    @Transactional(readOnly = true)
    public PageResponse<CustomerResponse> search(String search, Boolean active, int page, int size) {
        Boolean activeFilter = SecurityUtils.currentUser().isAdmin() ? active : Boolean.TRUE;
        Specification<Customer> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (search != null && !search.isBlank()) {
                String like = "%" + search.trim().toLowerCase() + "%";
                p.add(cb.or(cb.like(cb.lower(root.get("name")), like),
                        cb.like(cb.lower(cb.coalesce(root.get("phone"), "")), like),
                        cb.like(cb.lower(cb.coalesce(root.get("email"), "")), like)));
            }
            if (activeFilter != null) p.add(cb.equal(root.get("active"), activeFilter));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(repository.findAll(spec, Pages.of(page, size, Sort.by("name"))), CustomerResponse::from);
    }

    @Transactional(readOnly = true)
    public CustomerResponse findById(Long id) {
        return CustomerResponse.from(get(id));
    }

    /** Le vendeur peut créer un client pendant une vente s'il dispose de la permission CLIENT_CREER. */
    @Transactional
    public CustomerResponse create(CustomerRequest req) {
        UserPrincipal user = SecurityUtils.currentUser();
        SecurityUtils.requirePermission(PermissionCodes.CLIENT_CREER, "Vous n'êtes pas autorisé à créer des clients");
        Customer c = new Customer();
        apply(c, req);
        c.setCreatedBy(user.getId());
        repository.save(c);
        auditService.log("CREATION_CLIENT", "CUSTOMER", c.getId(), c.getName());
        return CustomerResponse.from(c);
    }

    @Transactional
    public CustomerResponse update(Long id, CustomerRequest req) {
        SecurityUtils.requirePermission(PermissionCodes.CLIENT_MODIFIER, "Vous n'êtes pas autorisé à modifier les clients");
        Customer c = get(id);
        apply(c, req);
        auditService.log("MODIFICATION_CLIENT", "CUSTOMER", id, c.getName());
        return CustomerResponse.from(c);
    }

    @Transactional
    public CustomerResponse setActive(Long id, boolean active) {
        Customer c = get(id);
        c.setActive(active);
        auditService.log(active ? "ACTIVATION_CLIENT" : "DESACTIVATION_CLIENT", "CUSTOMER", id, c.getName());
        return CustomerResponse.from(c);
    }

    @Transactional(readOnly = true)
    public CustomerSummary summary(Long id) {
        Customer c = get(id);
        return jdbcTemplate.queryForObject("""
                SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS total,
                       COALESCE(SUM(amount_paid), 0) AS paid
                FROM sales WHERE customer_id = ? AND status = 'VALIDEE'
                """, (rs, i) -> new CustomerSummary(c.getId(), c.getName(), rs.getLong("cnt"),
                rs.getBigDecimal("total"), rs.getBigDecimal("paid"),
                rs.getBigDecimal("total").subtract(rs.getBigDecimal("paid"))), id);
    }

    /** Créances clients : ventes validées non soldées. */
    @Transactional(readOnly = true)
    public List<CustomerSummary> debts() {
        return jdbcTemplate.query("""
                SELECT c.id, c.name, COUNT(s.id) AS cnt, SUM(s.total_amount) AS total, SUM(s.amount_paid) AS paid
                FROM customers c JOIN sales s ON s.customer_id = c.id
                WHERE s.status = 'VALIDEE'
                GROUP BY c.id, c.name
                HAVING SUM(s.total_amount) - SUM(s.amount_paid) > 0
                ORDER BY SUM(s.total_amount) - SUM(s.amount_paid) DESC
                """, (rs, i) -> new CustomerSummary(rs.getLong("id"), rs.getString("name"), rs.getLong("cnt"),
                rs.getBigDecimal("total"), rs.getBigDecimal("paid"),
                rs.getBigDecimal("total").subtract(rs.getBigDecimal("paid"))));
    }

    public Customer get(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Client", id));
    }

    private static void apply(Customer c, CustomerRequest req) {
        c.setName(req.name().trim());
        c.setPhone(trim(req.phone()));
        c.setEmail(trim(req.email()));
        c.setAddress(trim(req.address()));
        c.setNif(trim(req.nif()));
        c.setStat(trim(req.stat()));
        c.setNotes(req.notes());
    }

    private static String trim(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
