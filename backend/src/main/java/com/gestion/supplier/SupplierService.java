package com.gestion.supplier;

import com.gestion.audit.AuditService;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.Pages;
import com.gestion.supplier.SupplierDtos.SupplierRequest;
import com.gestion.supplier.SupplierDtos.SupplierResponse;
import com.gestion.supplier.SupplierDtos.SupplierSummary;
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
public class SupplierService {

    /** Statuts d'achat qui engagent une dette envers le fournisseur. */
    static final String ENGAGED_STATUSES = "('COMMANDE', 'PARTIELLEMENT_RECEPTIONNE', 'RECEPTIONNE')";

    private final SupplierRepository repository;
    private final AuditService auditService;
    private final JdbcTemplate jdbcTemplate;

    @Transactional(readOnly = true)
    public PageResponse<SupplierResponse> search(String search, Boolean active, int page, int size) {
        Specification<Supplier> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (search != null && !search.isBlank()) {
                String like = "%" + search.trim().toLowerCase() + "%";
                p.add(cb.or(cb.like(cb.lower(root.get("name")), like),
                        cb.like(cb.lower(cb.coalesce(root.get("contactName"), "")), like),
                        cb.like(cb.lower(cb.coalesce(root.get("phone"), "")), like)));
            }
            if (active != null) p.add(cb.equal(root.get("active"), active));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(repository.findAll(spec, Pages.of(page, size, Sort.by("name"))), SupplierResponse::from);
    }

    @Transactional(readOnly = true)
    public SupplierResponse findById(Long id) {
        return SupplierResponse.from(get(id));
    }

    @Transactional
    public SupplierResponse create(SupplierRequest req) {
        Supplier s = new Supplier();
        apply(s, req);
        repository.save(s);
        auditService.log("CREATION_FOURNISSEUR", "SUPPLIER", s.getId(), s.getName());
        return SupplierResponse.from(s);
    }

    @Transactional
    public SupplierResponse update(Long id, SupplierRequest req) {
        Supplier s = get(id);
        apply(s, req);
        auditService.log("MODIFICATION_FOURNISSEUR", "SUPPLIER", id, s.getName());
        return SupplierResponse.from(s);
    }

    @Transactional
    public SupplierResponse setActive(Long id, boolean active) {
        Supplier s = get(id);
        s.setActive(active);
        auditService.log(active ? "ACTIVATION_FOURNISSEUR" : "DESACTIVATION_FOURNISSEUR", "SUPPLIER", id, s.getName());
        return SupplierResponse.from(s);
    }

    @Transactional(readOnly = true)
    public SupplierSummary summary(Long id) {
        Supplier s = get(id);
        return jdbcTemplate.queryForObject("""
                SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS total, COALESCE(SUM(amount_paid), 0) AS paid
                FROM purchases WHERE supplier_id = ? AND status IN """ + ENGAGED_STATUSES,
                (rs, i) -> new SupplierSummary(s.getId(), s.getName(), rs.getLong("cnt"), rs.getBigDecimal("total"),
                        rs.getBigDecimal("paid"), rs.getBigDecimal("total").subtract(rs.getBigDecimal("paid"))), id);
    }

    /** Dettes fournisseurs : achats engagés non soldés. */
    @Transactional(readOnly = true)
    public List<SupplierSummary> debts() {
        return jdbcTemplate.query("""
                SELECT f.id, f.name, COUNT(a.id) AS cnt, SUM(a.total_amount) AS total, SUM(a.amount_paid) AS paid
                FROM suppliers f JOIN purchases a ON a.supplier_id = f.id
                WHERE a.status IN """ + ENGAGED_STATUSES + """
                 GROUP BY f.id, f.name
                 HAVING SUM(a.total_amount) - SUM(a.amount_paid) > 0
                 ORDER BY SUM(a.total_amount) - SUM(a.amount_paid) DESC
                """, (rs, i) -> new SupplierSummary(rs.getLong("id"), rs.getString("name"), rs.getLong("cnt"),
                rs.getBigDecimal("total"), rs.getBigDecimal("paid"),
                rs.getBigDecimal("total").subtract(rs.getBigDecimal("paid"))));
    }

    public Supplier get(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Fournisseur", id));
    }

    private static void apply(Supplier s, SupplierRequest req) {
        s.setName(req.name().trim());
        s.setContactName(trim(req.contactName()));
        s.setPhone(trim(req.phone()));
        s.setEmail(trim(req.email()));
        s.setAddress(trim(req.address()));
        s.setNif(trim(req.nif()));
        s.setStat(trim(req.stat()));
        s.setNotes(req.notes());
    }

    private static String trim(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }
}
