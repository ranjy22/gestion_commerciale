package com.gestion.inventory;

import com.gestion.audit.AuditService;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.BusinessException;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.DateRange;
import com.gestion.common.util.Pages;
import com.gestion.inventory.StockDtos.*;
import com.gestion.product.Product;
import com.gestion.product.ProductDtos.ProductResponse;
import com.gestion.product.ProductRepository;
import com.gestion.security.SecurityUtils;
import com.gestion.user.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Point d'entrée unique pour toute modification du stock. Chaque variation produit un
 * mouvement historisé ; le produit doit avoir été verrouillé (SELECT ... FOR UPDATE)
 * par l'appelant avant l'appel à {@link #applyMovement}.
 */
@Service
@RequiredArgsConstructor
public class StockService {

    private final StockMovementRepository movementRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;
    private final AuditService auditService;
    private final EntityManager entityManager;

    @Transactional(propagation = Propagation.MANDATORY)
    public StockMovement applyMovement(Product product, StockMovementType type, BigDecimal signedQuantity,
                                       String reason, String referenceType, Long referenceId,
                                       String referenceLabel) {
        if (signedQuantity == null || signedQuantity.signum() == 0) {
            throw new BusinessException("La quantité du mouvement ne peut pas être nulle");
        }
        BigDecimal before = product.getQuantity();
        BigDecimal after = before.add(signedQuantity);
        if (after.signum() < 0) {
            throw new BusinessException(String.format("Stock insuffisant pour « %s » : disponible %s %s, demandé %s",
                    product.getName(), before.stripTrailingZeros().toPlainString(), product.getUnit(),
                    signedQuantity.negate().stripTrailingZeros().toPlainString()));
        }
        product.setQuantity(after);

        StockMovement m = new StockMovement();
        m.setProduct(product);
        m.setType(type);
        m.setQuantity(signedQuantity);
        m.setStockBefore(before);
        m.setStockAfter(after);
        m.setReason(reason);
        m.setReferenceType(referenceType);
        m.setReferenceId(referenceId);
        m.setReferenceLabel(referenceLabel);
        m.setUser(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        return movementRepository.save(m);
    }

    /**
     * Réserve des quantités pour une commande transmise à la caisse (produit déjà verrouillé).
     * La réservation n'est pas un mouvement de stock : le stock physique ne change qu'au paiement.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void reserve(Product product, BigDecimal quantity) {
        if (product.getAvailableQuantity().compareTo(quantity) < 0) {
            throw new BusinessException(String.format("Stock insuffisant pour « %s » : disponible %s %s",
                    product.getName(), product.getAvailableQuantity().stripTrailingZeros().toPlainString(),
                    product.getUnit()));
        }
        product.setReservedQuantity(product.getReservedQuantity().add(quantity));
    }

    /** Libère une réservation (annulation, expiration, modification ou paiement de la commande). */
    @Transactional(propagation = Propagation.MANDATORY)
    public void release(Product product, BigDecimal quantity) {
        product.setReservedQuantity(product.getReservedQuantity().subtract(quantity).max(BigDecimal.ZERO));
    }

    /** Ajustement manuel justifié (RG06) : entrée, sortie, retour client ou fournisseur. */
    @Transactional
    public StockMovementResponse adjust(AdjustmentRequest req) {
        StockMovementType type = StockMovementType.valueOf(req.type());
        Product product = productRepository.findByIdForUpdate(req.productId())
                .orElseThrow(() -> new ResourceNotFoundException("Produit", req.productId()));
        BigDecimal qty = switch (type) {
            case AJUSTEMENT_ENTREE, RETOUR_CLIENT -> req.quantity();
            case AJUSTEMENT_SORTIE, RETOUR_FOURNISSEUR -> req.quantity().negate();
            default -> throw new BusinessException("Type d'ajustement non autorisé");
        };
        StockMovement m = applyMovement(product, type, qty, req.reason().trim(), "AJUSTEMENT", null, null);
        auditService.log("AJUSTEMENT_STOCK", "PRODUCT", product.getId(),
                type + " " + qty.toPlainString() + " - " + req.reason());
        return StockMovementResponse.from(m);
    }

    /** Inventaire physique : les écarts entre stock théorique et stock compté deviennent des mouvements. */
    @Transactional
    public InventoryResult inventory(InventoryRequest req) {
        Map<Long, BigDecimal> counted = new LinkedHashMap<>();
        for (InventoryLine line : req.lines()) {
            if (counted.put(line.productId(), line.countedQuantity()) != null) {
                throw new BusinessException("Produit en double dans l'inventaire (id " + line.productId() + ")");
            }
        }
        List<Product> products = productRepository.findAllByIdForUpdate(counted.keySet());
        if (products.size() != counted.size()) {
            throw new BusinessException("Un ou plusieurs produits de l'inventaire sont introuvables");
        }
        List<StockMovementResponse> movements = new ArrayList<>();
        for (Product p : products) {
            BigDecimal diff = counted.get(p.getId()).subtract(p.getQuantity());
            if (diff.signum() != 0) {
                StockMovement m = applyMovement(p, StockMovementType.INVENTAIRE, diff,
                        "Inventaire : " + req.reason().trim(), "INVENTAIRE", null, null);
                movements.add(StockMovementResponse.from(m));
            }
        }
        auditService.log("INVENTAIRE", "STOCK", null,
                req.lines().size() + " produit(s) comptés, " + movements.size() + " écart(s) - " + req.reason());
        return new InventoryResult(req.lines().size(), movements.size(), movements);
    }

    @Transactional(readOnly = true)
    public PageResponse<StockMovementResponse> movements(Long productId, String type, LocalDate from, LocalDate to,
                                                         int page, int size) {
        LocalDateTime start = DateRange.startOrNull(from);
        LocalDateTime end = DateRange.endOrNull(to);
        StockMovementType t = type == null || type.isBlank() ? null : StockMovementType.valueOf(type);
        Specification<StockMovement> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (productId != null) p.add(cb.equal(root.get("product").get("id"), productId));
            if (t != null) p.add(cb.equal(root.get("type"), t));
            if (start != null) p.add(cb.greaterThanOrEqualTo(root.get("createdAt"), start));
            if (end != null) p.add(cb.lessThan(root.get("createdAt"), end));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(movementRepository.findAll(spec, Pages.of(page, size, Sort.by(Sort.Direction.DESC, "id"))),
                StockMovementResponse::from);
    }

    @Transactional(readOnly = true)
    public List<ProductResponse> alerts() {
        return productRepository.findLowStock().stream().map(p -> ProductResponse.from(p, true)).toList();
    }

    @Transactional(readOnly = true)
    public StockValuation valuation() {
        Object[] row = (Object[]) entityManager.createQuery("""
                SELECT COUNT(p), COALESCE(SUM(p.quantity), 0),
                       COALESCE(SUM(p.quantity * p.purchasePrice), 0), COALESCE(SUM(p.quantity * p.salePrice), 0)
                FROM Product p WHERE p.active = true
                """).getSingleResult();
        return new StockValuation(((Number) row[0]).longValue(), toBig(row[1]), toBig(row[2]), toBig(row[3]));
    }

    private static BigDecimal toBig(Object o) {
        return o instanceof BigDecimal b ? b : new BigDecimal(String.valueOf(o));
    }
}
