package com.gestion.purchase;

import com.gestion.audit.AuditService;
import com.gestion.common.SequenceService;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.BusinessException;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.DateRange;
import com.gestion.common.util.Money;
import com.gestion.common.util.Pages;
import com.gestion.inventory.StockMovementType;
import com.gestion.inventory.StockService;
import com.gestion.payment.PaymentService;
import com.gestion.product.Product;
import com.gestion.product.ProductPackaging;
import com.gestion.product.ProductRepository;
import com.gestion.purchase.PurchaseDtos.*;
import com.gestion.security.SecurityUtils;
import com.gestion.supplier.Supplier;
import com.gestion.supplier.SupplierService;
import com.gestion.user.UserRepository;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Cycle d'un achat : BROUILLON → EN_ATTENTE_VALIDATION → COMMANDE → PARTIELLEMENT_RECEPTIONNE → RECEPTIONNE
 * (ou ANNULE). RG05 : le stock n'augmente qu'à la réception effective des marchandises.
 */
@Service
@RequiredArgsConstructor
public class PurchaseService {

    private final PurchaseRepository purchaseRepository;
    private final ProductRepository productRepository;
    private final SupplierService supplierService;
    private final UserRepository userRepository;
    private final StockService stockService;
    private final PaymentService paymentService;
    private final SequenceService sequenceService;
    private final AuditService auditService;

    @Transactional
    public PurchaseDetailResponse create(PurchaseRequest req) {
        Purchase purchase = new Purchase();
        purchase.setReference(sequenceService.next(SequenceService.PURCHASE));
        purchase.setCreatedBy(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        apply(purchase, req);
        purchaseRepository.save(purchase);
        auditService.log("CREATION_ACHAT", "PURCHASE", purchase.getId(),
                purchase.getReference() + " - " + purchase.getSupplier().getName());
        return toDetail(purchase);
    }

    @Transactional
    public PurchaseDetailResponse update(Long id, PurchaseRequest req) {
        Purchase purchase = lock(id);
        if (!purchase.isEditable()) {
            throw new BusinessException("Seul un achat en brouillon ou en attente de validation peut être modifié");
        }
        purchase.getItems().clear();
        apply(purchase, req);
        auditService.log("MODIFICATION_ACHAT", "PURCHASE", id, purchase.getReference());
        return toDetail(purchase);
    }

    @Transactional
    public PurchaseDetailResponse submit(Long id) {
        Purchase purchase = lock(id);
        requireStatus(purchase, PurchaseStatus.BROUILLON);
        purchase.setStatus(PurchaseStatus.EN_ATTENTE_VALIDATION);
        auditService.log("SOUMISSION_ACHAT", "PURCHASE", id, purchase.getReference());
        return toDetail(purchase);
    }

    /** Validation de la commande : elle est transmise au fournisseur (aucun effet sur le stock). */
    @Transactional
    public PurchaseDetailResponse validate(Long id) {
        Purchase purchase = lock(id);
        requireStatus(purchase, PurchaseStatus.BROUILLON, PurchaseStatus.EN_ATTENTE_VALIDATION);
        purchase.setStatus(PurchaseStatus.COMMANDE);
        purchase.setValidatedAt(LocalDateTime.now());
        purchase.setValidatedBy(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        auditService.log("VALIDATION_ACHAT", "PURCHASE", id,
                purchase.getReference() + " - " + purchase.getTotalAmount().toPlainString());
        return toDetail(purchase);
    }

    /** Réception (totale ou partielle) : entrée en stock et mise à jour du coût moyen pondéré. */
    @Transactional
    public PurchaseDetailResponse receive(Long id, ReceiveRequest req) {
        Purchase purchase = lock(id);
        requireStatus(purchase, PurchaseStatus.COMMANDE, PurchaseStatus.PARTIELLEMENT_RECEPTIONNE);

        Map<Long, PurchaseItem> items = purchase.getItems().stream()
                .collect(Collectors.toMap(PurchaseItem::getId, Function.identity()));
        Map<Long, BigDecimal> received = new LinkedHashMap<>();
        for (ReceiveLine line : req.lines()) {
            PurchaseItem item = items.get(line.itemId());
            if (item == null) {
                throw new BusinessException("La ligne " + line.itemId() + " n'appartient pas à cet achat");
            }
            received.merge(line.itemId(), line.quantity(), BigDecimal::add);
        }
        Set<Long> productIds = received.keySet().stream().map(i -> items.get(i).getProduct().getId())
                .collect(Collectors.toSet());
        Map<Long, Product> products = productRepository.findAllByIdForUpdate(productIds).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));

        StringBuilder details = new StringBuilder(purchase.getReference());
        for (var e : received.entrySet()) {
            PurchaseItem item = items.get(e.getKey());
            BigDecimal qty = e.getValue();
            if (qty.compareTo(item.getRemainingQuantity()) > 0) {
                throw new BusinessException("Quantité reçue supérieure au reste à recevoir pour « "
                        + item.getProduct().getName() + " » (reste " + item.getRemainingQuantity().stripTrailingZeros()
                        .toPlainString() + ")");
            }
            Product product = products.get(item.getProduct().getId());
            // Achat au carton : le stock (en unités de base) reçoit cartons × coefficient,
            // et le coût d'une unité de base vaut le prix du carton / coefficient.
            BigDecimal factor = item.getPackagingFactor();
            BigDecimal baseQty = qty.multiply(factor).setScale(3, RoundingMode.HALF_UP);
            BigDecimal baseUnitCost = item.getUnitPrice().divide(factor, 4, RoundingMode.HALF_UP);
            updateAverageCost(product, baseQty, baseUnitCost);
            String reason = "Réception " + purchase.getReference()
                    + (item.getPackagingName() != null ? " (" + qty.stripTrailingZeros().toPlainString() + " "
                    + item.getPurchaseUnit() + ")" : "")
                    + (req.notes() != null && !req.notes().isBlank() ? " - " + req.notes().trim() : "");
            stockService.applyMovement(product, StockMovementType.ENTREE_ACHAT, baseQty,
                    reason.length() > 255 ? reason.substring(0, 255) : reason, "ACHAT", purchase.getId(),
                    purchase.getReference());
            item.setQuantityReceived(item.getQuantityReceived().add(qty));
            details.append(" | ").append(product.getSku()).append(" +").append(baseQty.stripTrailingZeros().toPlainString());
        }

        boolean complete = purchase.getItems().stream().allMatch(i -> i.getRemainingQuantity().signum() <= 0);
        purchase.setStatus(complete ? PurchaseStatus.RECEPTIONNE : PurchaseStatus.PARTIELLEMENT_RECEPTIONNE);
        auditService.log("RECEPTION_ACHAT", "PURCHASE", id, details.toString());
        return toDetail(purchase);
    }

    @Transactional
    public PurchaseDetailResponse cancel(Long id, String reason) {
        Purchase purchase = lock(id);
        if (purchase.getStatus() == PurchaseStatus.ANNULE) {
            throw new BusinessException("Cet achat est déjà annulé");
        }
        boolean anyReceived = purchase.getItems().stream().anyMatch(i -> i.getQuantityReceived().signum() > 0);
        if (anyReceived) {
            throw new BusinessException("Impossible d'annuler un achat dont des marchandises ont été réceptionnées : "
                    + "utilisez un retour fournisseur");
        }
        if (purchase.getAmountPaid().signum() > 0) {
            throw new BusinessException("Des paiements ont été enregistrés : annulez-les avant d'annuler l'achat");
        }
        purchase.setStatus(PurchaseStatus.ANNULE);
        purchase.setCancelReason(reason);
        purchase.setCancelledAt(LocalDateTime.now());
        purchase.setCancelledBy(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        auditService.log("ANNULATION_ACHAT", "PURCHASE", id, purchase.getReference() + " - " + reason);
        return toDetail(purchase);
    }

    @Transactional(readOnly = true)
    public PageResponse<PurchaseResponse> search(String search, String status, Long supplierId, LocalDate from,
                                                 LocalDate to, int page, int size) {
        Specification<Purchase> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (search != null && !search.isBlank())
                p.add(cb.like(cb.lower(root.get("reference")), "%" + search.trim().toLowerCase() + "%"));
            if (status != null && !status.isBlank()) p.add(cb.equal(root.get("status"), PurchaseStatus.valueOf(status)));
            if (supplierId != null) p.add(cb.equal(root.get("supplier").get("id"), supplierId));
            if (from != null) p.add(cb.greaterThanOrEqualTo(root.get("orderDate"), from));
            if (to != null) p.add(cb.lessThanOrEqualTo(root.get("orderDate"), to));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(purchaseRepository.findAll(spec, Pages.of(page, size, Sort.by(Sort.Direction.DESC, "id"))),
                PurchaseResponse::from);
    }

    @Transactional(readOnly = true)
    public PurchaseDetailResponse findById(Long id) {
        return toDetail(purchaseRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Achat", id)));
    }

    // ------------------------------------------------------------------ utilitaires

    private void apply(Purchase purchase, PurchaseRequest req) {
        Supplier supplier = supplierService.get(req.supplierId());
        if (!supplier.isActive()) {
            throw new BusinessException("Ce fournisseur est désactivé");
        }
        purchase.setSupplier(supplier);
        purchase.setOrderDate(req.orderDate() != null ? req.orderDate() : LocalDate.now());
        purchase.setExpectedDate(req.expectedDate());
        purchase.setNotes(req.notes());
        BigDecimal total = BigDecimal.ZERO;
        for (PurchaseItemRequest line : req.items()) {
            Product product = productRepository.findById(line.productId())
                    .orElseThrow(() -> new ResourceNotFoundException("Produit", line.productId()));
            PurchaseItem item = new PurchaseItem();
            item.setProduct(product);
            if (line.packagingId() != null) {
                ProductPackaging packaging = product.findPackaging(line.packagingId())
                        .orElseThrow(() -> new BusinessException("Conditionnement inconnu pour « " + product.getName() + " »"));
                item.setPackaging(packaging);
                item.setPackagingName(packaging.getName());
                item.setPackagingFactor(packaging.getFactor());
            }
            item.setQuantityOrdered(line.quantity());
            item.setUnitPrice(Money.of(line.unitPrice()));
            item.setLineTotal(Money.of(item.getUnitPrice().multiply(line.quantity())));
            purchase.addItem(item);
            total = total.add(item.getLineTotal());
        }
        purchase.setTotalAmount(Money.of(total)); // RG08
    }

    /** Coût moyen unitaire pondéré (CMUP) utilisé pour le calcul de la marge. */
    private static void updateAverageCost(Product product, BigDecimal qty, BigDecimal unitPrice) {
        BigDecimal stock = product.getQuantity().max(BigDecimal.ZERO);
        BigDecimal newQty = stock.add(qty);
        if (newQty.signum() <= 0) {
            product.setPurchasePrice(unitPrice.setScale(2, RoundingMode.HALF_UP));
            return;
        }
        BigDecimal value = stock.multiply(product.getPurchasePrice()).add(qty.multiply(unitPrice));
        product.setPurchasePrice(value.divide(newQty, 2, RoundingMode.HALF_UP));
    }

    private Purchase lock(Long id) {
        return purchaseRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("Achat", id));
    }

    private static void requireStatus(Purchase p, PurchaseStatus... allowed) {
        if (!Arrays.asList(allowed).contains(p.getStatus())) {
            throw new BusinessException("Opération impossible : l'achat " + p.getReference() + " est au statut "
                    + p.getStatus());
        }
    }

    private PurchaseDetailResponse toDetail(Purchase p) {
        return new PurchaseDetailResponse(PurchaseResponse.from(p),
                p.getItems().stream().map(PurchaseItemResponse::from).toList(),
                p.getId() == null ? List.of() : paymentService.forPurchase(p.getId()),
                p.getNotes(),
                p.getValidatedBy() != null ? p.getValidatedBy().getFullName() : null, p.getValidatedAt(),
                p.getCancelledBy() != null ? p.getCancelledBy().getFullName() : null, p.getCancelledAt(),
                p.getCancelReason());
    }
}
