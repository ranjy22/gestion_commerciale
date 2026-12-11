package com.gestion.sale;

import com.gestion.audit.AuditService;
import com.gestion.common.SequenceService;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.BusinessException;
import com.gestion.common.exception.ForbiddenOperationException;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.DateRange;
import com.gestion.common.util.Money;
import com.gestion.common.util.Pages;
import com.gestion.customer.Customer;
import com.gestion.customer.CustomerRepository;
import com.gestion.inventory.StockMovementType;
import com.gestion.inventory.StockService;
import com.gestion.invoice.InvoiceService;
import com.gestion.payment.Payment;
import com.gestion.payment.PaymentDirection;
import com.gestion.payment.PaymentDtos.PaymentRequest;
import com.gestion.payment.PaymentRepository;
import com.gestion.payment.PaymentService;
import com.gestion.payment.PaymentStatus;
import com.gestion.product.Product;
import com.gestion.product.ProductRepository;
import com.gestion.sale.SaleDtos.*;
import com.gestion.security.SecurityUtils;
import com.gestion.security.UserPrincipal;
import com.gestion.user.PermissionCodes;
import com.gestion.user.User;
import com.gestion.user.UserRepository;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Règles de vente appliquées côté serveur :
 * RG02 (prix), RG03 (sortie de stock), RG04 (stock suffisant), RG07 (vendeur), RG08 (calculs),
 * RG09 (solde restant), RG10 (annulation historisée).
 */
@Service
@RequiredArgsConstructor
public class SaleService {

    private final SaleRepository saleRepository;
    private final ProductRepository productRepository;
    private final CustomerRepository customerRepository;
    private final UserRepository userRepository;
    private final PaymentRepository paymentRepository;
    private final PaymentService paymentService;
    private final StockService stockService;
    private final InvoiceService invoiceService;
    private final SequenceService sequenceService;
    private final AuditService auditService;

    /**
     * Enregistre et valide une vente de façon atomique.
     * <p>
     * Concurrence : les lignes produits sont verrouillées (SELECT ... FOR UPDATE, dans l'ordre des id)
     * avant le contrôle du stock. Si deux vendeurs vendent le dernier article au même moment, la
     * seconde transaction attend la fin de la première, relit le stock à jour et échoue proprement
     * avec « Stock insuffisant ». La contrainte CHECK (quantity >= 0) sert de garde-fou ultime.
     */
    @Transactional
    public SaleDetailResponse create(CreateSaleRequest req) {
        UserPrincipal user = SecurityUtils.currentUser();

        Set<Long> productIds = req.items().stream().map(SaleItemRequest::productId).collect(Collectors.toSet());
        Map<Long, Product> products = productRepository.findAllByIdForUpdate(productIds).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        if (products.size() != productIds.size()) {
            throw new BusinessException("Un ou plusieurs produits du panier sont introuvables");
        }

        Customer customer = null;
        if (req.customerId() != null) {
            customer = customerRepository.findById(req.customerId())
                    .orElseThrow(() -> new ResourceNotFoundException("Client", req.customerId()));
            if (!customer.isActive()) {
                throw new BusinessException("Ce client est désactivé");
            }
        }

        Sale sale = new Sale();
        sale.setSeller(userRepository.getReferenceById(user.getId())); // RG07
        sale.setCustomer(customer);
        sale.setNotes(req.notes());

        // RG08 : calcul automatique des montants
        BigDecimal subtotal = BigDecimal.ZERO;
        Map<Long, BigDecimal> requested = new HashMap<>();
        for (SaleItemRequest line : req.items()) {
            Product p = products.get(line.productId());
            if (!p.isActive()) {
                throw new BusinessException("Le produit « " + p.getName() + " » n'est plus en vente");
            }
            BigDecimal price = line.unitPrice() == null ? p.getSalePrice() : Money.of(line.unitPrice());
            if (price.compareTo(p.getSalePrice()) != 0) {
                SecurityUtils.requirePermission(PermissionCodes.VENTE_MODIFIER_PRIX,
                        "Vous n'êtes pas autorisé à modifier le prix de vente (" + p.getName() + ")"); // RG02
            }
            BigDecimal gross = Money.of(price.multiply(line.quantity()));
            BigDecimal discount = Money.of(line.discountAmount());
            if (discount.signum() > 0) {
                SecurityUtils.requirePermission(PermissionCodes.VENTE_REMISE, "Vous n'êtes pas autorisé à accorder des remises");
            }
            if (discount.compareTo(gross) > 0) {
                throw new BusinessException("La remise dépasse le montant de la ligne « " + p.getName() + " »");
            }
            SaleItem item = new SaleItem();
            item.setProduct(p);
            item.setProductName(p.getName());
            item.setProductSku(p.getSku());
            item.setUnit(p.getUnit());
            item.setQuantity(line.quantity());
            item.setUnitPrice(price);
            item.setUnitCost(p.getPurchasePrice());
            item.setDiscountAmount(discount);
            item.setLineTotal(gross.subtract(discount));
            sale.addItem(item);
            subtotal = subtotal.add(item.getLineTotal());
            requested.merge(p.getId(), line.quantity(), BigDecimal::add);
        }

        // RG04 : contrôle du stock (sur les lignes verrouillées) avant toute écriture
        for (var e : requested.entrySet()) {
            Product p = products.get(e.getKey());
            if (p.getQuantity().compareTo(e.getValue()) < 0) {
                throw new BusinessException(String.format("Stock insuffisant pour « %s » : disponible %s %s",
                        p.getName(), p.getQuantity().stripTrailingZeros().toPlainString(), p.getUnit()));
            }
        }

        BigDecimal globalDiscount = Money.of(req.discountAmount());
        if (globalDiscount.signum() > 0) {
            SecurityUtils.requirePermission(PermissionCodes.VENTE_REMISE, "Vous n'êtes pas autorisé à accorder des remises");
        }
        if (globalDiscount.compareTo(subtotal) > 0) {
            throw new BusinessException("La remise globale dépasse le montant de la vente");
        }
        sale.setSubtotal(Money.of(subtotal));
        sale.setDiscountAmount(globalDiscount);
        sale.setTotalAmount(Money.of(subtotal.subtract(globalDiscount)));

        List<PaymentRequest> payments = req.payments() == null ? List.of() : req.payments();
        BigDecimal paymentsTotal = payments.stream().map(p -> Money.of(p.amount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (paymentsTotal.compareTo(sale.getTotalAmount()) > 0) {
            throw new BusinessException("Le total des paiements dépasse le montant de la vente");
        }
        if (!payments.isEmpty()) {
            SecurityUtils.requirePermission(PermissionCodes.CAISSE_ENCAISSER, "Vous n'êtes pas autorisé à encaisser");
        }
        if (paymentsTotal.compareTo(sale.getTotalAmount()) < 0) {
            SecurityUtils.requirePermission(PermissionCodes.VENTE_CREDIT,
                    "Vente à crédit non autorisée : le montant total doit être encaissé");
            if (customer == null) {
                throw new BusinessException("Sélectionnez un client pour une vente à crédit ou un paiement partiel");
            }
        }
        if (req.amountTendered() != null && req.amountTendered().signum() > 0) {
            BigDecimal tendered = Money.of(req.amountTendered());
            if (tendered.compareTo(paymentsTotal) < 0) {
                throw new BusinessException("La somme remise par le client est inférieure au montant encaissé");
            }
            sale.setAmountTendered(tendered);
            sale.setChangeDue(tendered.subtract(paymentsTotal));
        }

        sale.setReference(sequenceService.next(SequenceService.SALE));
        saleRepository.save(sale);

        // RG03 : la vente validée diminue le stock (mouvements historisés)
        for (SaleItem item : sale.getItems()) {
            stockService.applyMovement(products.get(item.getProduct().getId()), StockMovementType.SORTIE_VENTE,
                    item.getQuantity().negate(), "Vente " + sale.getReference(), "VENTE", sale.getId(),
                    sale.getReference());
        }

        for (PaymentRequest p : payments) {
            paymentService.addSalePayment(sale, p);
        }
        sale.refreshPaymentStatus();

        invoiceService.createForSale(sale);
        auditService.log("VENTE", "SALE", sale.getId(), sale.getReference() + " - total "
                + sale.getTotalAmount().toPlainString() + ", payé " + sale.getAmountPaid().toPlainString());
        return toDetail(sale);
    }

    /** Annulation directe : administrateur, ou vendeur autorisé (VENTE_ANNULER) sur ses propres ventes. */
    @Transactional
    public SaleDetailResponse cancel(Long id, String reason) {
        UserPrincipal user = SecurityUtils.currentUser();
        Sale sale = saleRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("Vente", id));
        if (sale.getStatus() == SaleStatus.ANNULEE) {
            throw new BusinessException("Cette vente est déjà annulée");
        }
        if (!user.isAdmin()) {
            if (!sale.getSeller().getId().equals(user.getId())) {
                throw new ForbiddenOperationException("Vous ne pouvez annuler que vos propres ventes");
            }
            SecurityUtils.requirePermission(PermissionCodes.VENTE_ANNULER,
                    "Annulation non autorisée : envoyez une demande d'annulation à l'administrateur");
        }

        // Retour des articles en stock
        Set<Long> ids = sale.getItems().stream().map(i -> i.getProduct().getId()).collect(Collectors.toSet());
        Map<Long, Product> products = productRepository.findAllByIdForUpdate(ids).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        for (SaleItem item : sale.getItems()) {
            stockService.applyMovement(products.get(item.getProduct().getId()), StockMovementType.ANNULATION_VENTE,
                    item.getQuantity(), "Annulation " + sale.getReference() + " : " + reason, "VENTE", sale.getId(),
                    sale.getReference());
        }

        // Remboursement des encaissements
        for (Payment p : paymentRepository.findBySaleIdOrderByIdAsc(sale.getId())) {
            if (p.getStatus() == PaymentStatus.VALIDE && p.getDirection() == PaymentDirection.ENCAISSEMENT) {
                paymentService.refund(sale, p, reason);
            }
        }

        User canceller = userRepository.getReferenceById(user.getId());
        sale.setStatus(SaleStatus.ANNULEE);
        sale.setCancelReason(reason);
        sale.setCancelledAt(LocalDateTime.now());
        sale.setCancelledBy(canceller);
        sale.setCancelRequested(false);
        invoiceService.createCreditNote(sale);
        auditService.log("ANNULATION_VENTE", "SALE", sale.getId(), sale.getReference() + " - " + reason);
        return toDetail(sale);
    }

    /** Demande d'annulation par le vendeur (accès restreint) : traitée par l'administrateur. */
    @Transactional
    public SaleDetailResponse requestCancel(Long id, String reason) {
        UserPrincipal user = SecurityUtils.currentUser();
        Sale sale = saleRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("Vente", id));
        if (!user.isAdmin() && !sale.getSeller().getId().equals(user.getId())) {
            throw new ForbiddenOperationException("Vous ne pouvez agir que sur vos propres ventes");
        }
        if (sale.getStatus() == SaleStatus.ANNULEE) {
            throw new BusinessException("Cette vente est déjà annulée");
        }
        if (sale.isCancelRequested()) {
            throw new BusinessException("Une demande d'annulation est déjà en attente");
        }
        sale.setCancelRequested(true);
        sale.setCancelRequestReason(reason);
        sale.setCancelRequestedAt(LocalDateTime.now());
        sale.setCancelRequestedBy(userRepository.getReferenceById(user.getId()));
        auditService.log("DEMANDE_ANNULATION_VENTE", "SALE", id, sale.getReference() + " - " + reason);
        return toDetail(sale);
    }

    @Transactional
    public SaleDetailResponse rejectCancelRequest(Long id, String reason) {
        Sale sale = saleRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("Vente", id));
        if (!sale.isCancelRequested()) {
            throw new BusinessException("Aucune demande d'annulation en attente pour cette vente");
        }
        sale.setCancelRequested(false);
        auditService.log("REFUS_ANNULATION_VENTE", "SALE", id, sale.getReference() + " - " + reason);
        return toDetail(sale);
    }

    @Transactional(readOnly = true)
    public PageResponse<SaleResponse> search(String search, String status, String paymentStatus, Long sellerId,
                                             Long customerId, Boolean cancelRequested, LocalDate from, LocalDate to,
                                             int page, int size) {
        UserPrincipal user = SecurityUtils.currentUser();
        // Le vendeur ne consulte que ses propres ventes
        Long seller = user.isAdmin() ? sellerId : user.getId();
        LocalDateTime start = DateRange.startOrNull(from);
        LocalDateTime end = DateRange.endOrNull(to);
        Specification<Sale> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (seller != null) p.add(cb.equal(root.get("seller").get("id"), seller));
            if (customerId != null) p.add(cb.equal(root.get("customer").get("id"), customerId));
            if (status != null && !status.isBlank()) p.add(cb.equal(root.get("status"), SaleStatus.valueOf(status)));
            if (paymentStatus != null && !paymentStatus.isBlank())
                p.add(cb.equal(root.get("paymentStatus"), SalePaymentStatus.valueOf(paymentStatus)));
            if (cancelRequested != null) p.add(cb.equal(root.get("cancelRequested"), cancelRequested));
            if (start != null) p.add(cb.greaterThanOrEqualTo(root.get("saleDate"), start));
            if (end != null) p.add(cb.lessThan(root.get("saleDate"), end));
            if (search != null && !search.isBlank()) {
                String like = "%" + search.trim().toLowerCase() + "%";
                var c = root.join("customer", JoinType.LEFT);
                p.add(cb.or(cb.like(cb.lower(root.get("reference")), like), cb.like(cb.lower(c.get("name")), like)));
            }
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(saleRepository.findAll(spec, Pages.of(page, size, Sort.by(Sort.Direction.DESC, "id"))),
                SaleResponse::from);
    }

    @Transactional(readOnly = true)
    public SaleDetailResponse findById(Long id) {
        Sale sale = saleRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Vente", id));
        UserPrincipal user = SecurityUtils.currentUser();
        if (!user.isAdmin() && !sale.getSeller().getId().equals(user.getId())) {
            throw new ForbiddenOperationException("Vous ne pouvez consulter que vos propres ventes");
        }
        return toDetail(sale);
    }

    private SaleDetailResponse toDetail(Sale s) {
        return new SaleDetailResponse(SaleResponse.from(s),
                s.getItems().stream().map(SaleItemResponse::from).toList(),
                paymentService.forSale(s.getId()),
                invoiceService.forSale(s.getId()),
                s.getAmountTendered(), s.getChangeDue(), s.getNotes(), s.getCancelRequestReason(),
                s.getCancelRequestedBy() != null ? s.getCancelRequestedBy().getFullName() : null,
                s.getCancelRequestedAt(), s.getCancelReason(),
                s.getCancelledBy() != null ? s.getCancelledBy().getFullName() : null, s.getCancelledAt());
    }
}
