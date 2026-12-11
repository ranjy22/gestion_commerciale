package com.gestion.payment;

import com.gestion.audit.AuditService;
import com.gestion.common.SequenceService;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.BusinessException;
import com.gestion.common.exception.ForbiddenOperationException;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.DateRange;
import com.gestion.common.util.Money;
import com.gestion.common.util.Pages;
import com.gestion.payment.PaymentDtos.*;
import com.gestion.purchase.Purchase;
import com.gestion.purchase.PurchaseRepository;
import com.gestion.sale.Sale;
import com.gestion.sale.SaleRepository;
import com.gestion.sale.SaleStatus;
import com.gestion.security.SecurityUtils;
import com.gestion.security.UserPrincipal;
import com.gestion.settings.SettingsService;
import com.gestion.user.PermissionCodes;
import com.gestion.user.UserRepository;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class PaymentService {

    private final PaymentRepository paymentRepository;
    private final PaymentMethodRepository methodRepository;
    private final SaleRepository saleRepository;
    private final PurchaseRepository purchaseRepository;
    private final UserRepository userRepository;
    private final SequenceService sequenceService;
    private final SettingsService settingsService;
    private final AuditService auditService;
    private final JdbcTemplate jdbcTemplate;

    // ------------------------------------------------------------------ encaissements clients

    /**
     * Ajoute un encaissement à une vente déjà verrouillée par l'appelant.
     * Le montant ne peut pas dépasser le solde restant (RG08, RG09).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Payment addSalePayment(Sale sale, PaymentRequest req) {
        if (sale.getStatus() != SaleStatus.VALIDEE) {
            throw new BusinessException("Impossible d'encaisser une vente annulée");
        }
        BigDecimal amount = Money.of(req.amount());
        if (amount.compareTo(sale.getBalance()) > 0) {
            throw new BusinessException("Le montant (" + amount.toPlainString()
                    + ") dépasse le solde restant de la vente (" + sale.getBalance().toPlainString() + ")");
        }
        Payment p = newPayment(PaymentDirection.ENCAISSEMENT, req, amount);
        p.setSale(sale);
        p.setCustomer(sale.getCustomer());
        paymentRepository.save(p);
        sale.setAmountPaid(sale.getAmountPaid().add(amount));
        sale.refreshPaymentStatus();
        return p;
    }

    /** Encaissement ultérieur (règlement d'une créance) : vendeur autorisé, sur ses propres ventes. */
    @Transactional
    public PaymentResponse collectForSale(Long saleId, PaymentRequest req) {
        UserPrincipal user = SecurityUtils.currentUser();
        SecurityUtils.requirePermission(PermissionCodes.CAISSE_ENCAISSER, "Vous n'êtes pas autorisé à encaisser");
        Sale sale = saleRepository.findByIdForUpdate(saleId)
                .orElseThrow(() -> new ResourceNotFoundException("Vente", saleId));
        if (!user.isAdmin() && !sale.getSeller().getId().equals(user.getId())) {
            throw new ForbiddenOperationException("Vous ne pouvez encaisser que vos propres ventes");
        }
        Payment p = addSalePayment(sale, req);
        auditService.log("ENCAISSEMENT", "SALE", sale.getId(),
                p.getReference() + " : " + p.getAmount().toPlainString() + " (" + p.getPaymentMethod().getName() + ")");
        return PaymentResponse.from(p);
    }

    /** Remboursement d'un encaissement suite à l'annulation d'une vente (avoir). */
    @Transactional(propagation = Propagation.MANDATORY)
    public Payment refund(Sale sale, Payment original, String reason) {
        Payment p = new Payment();
        p.setReference(sequenceService.next(SequenceService.PAYMENT_OUT));
        p.setDirection(PaymentDirection.DECAISSEMENT);
        p.setSale(sale);
        p.setCustomer(sale.getCustomer());
        p.setPaymentMethod(original.getPaymentMethod());
        p.setAmount(original.getAmount());
        p.setNotes(truncate("Remboursement " + original.getReference() + " - " + reason, 255));
        p.setCreatedBy(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        return paymentRepository.save(p);
    }

    // ------------------------------------------------------------------ décaissements fournisseurs

    @Transactional
    public PaymentResponse payPurchase(Long purchaseId, PaymentRequest req) {
        Purchase purchase = purchaseRepository.findByIdForUpdate(purchaseId)
                .orElseThrow(() -> new ResourceNotFoundException("Achat", purchaseId));
        if (!purchase.isEngaged()) {
            throw new BusinessException("Seul un achat validé (commandé ou réceptionné) peut être réglé");
        }
        BigDecimal amount = Money.of(req.amount());
        if (amount.compareTo(purchase.getBalance()) > 0) {
            throw new BusinessException("Le montant dépasse le solde restant dû au fournisseur ("
                    + purchase.getBalance().toPlainString() + ")");
        }
        Payment p = newPayment(PaymentDirection.DECAISSEMENT, req, amount);
        p.setPurchase(purchase);
        p.setSupplier(purchase.getSupplier());
        paymentRepository.save(p);
        purchase.setAmountPaid(purchase.getAmountPaid().add(amount));
        auditService.log("PAIEMENT_FOURNISSEUR", "PURCHASE", purchase.getId(),
                p.getReference() + " : " + amount.toPlainString());
        return PaymentResponse.from(p);
    }

    // ------------------------------------------------------------------ annulation

    /** Annulation d'un paiement saisi par erreur (administrateur) : historisée (RG10). */
    @Transactional
    public PaymentResponse cancel(Long id, String reason) {
        Payment p = paymentRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Paiement", id));
        if (p.getStatus() == PaymentStatus.ANNULE) {
            throw new BusinessException("Ce paiement est déjà annulé");
        }
        if (p.getSale() != null) {
            Sale sale = saleRepository.findByIdForUpdate(p.getSale().getId()).orElseThrow();
            if (sale.getStatus() == SaleStatus.ANNULEE) {
                throw new BusinessException("Les paiements d'une vente annulée ne peuvent plus être modifiés");
            }
            sale.setAmountPaid(sale.getAmountPaid().subtract(p.getAmount()));
            sale.refreshPaymentStatus();
        }
        if (p.getPurchase() != null) {
            Purchase purchase = purchaseRepository.findByIdForUpdate(p.getPurchase().getId()).orElseThrow();
            purchase.setAmountPaid(purchase.getAmountPaid().subtract(p.getAmount()));
        }
        p.setStatus(PaymentStatus.ANNULE);
        p.setCancelReason(reason);
        p.setCancelledAt(LocalDateTime.now());
        p.setCancelledBy(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        auditService.log("ANNULATION_PAIEMENT", "PAYMENT", id, p.getReference() + " - " + reason);
        return PaymentResponse.from(p);
    }

    // ------------------------------------------------------------------ consultation

    @Transactional(readOnly = true)
    public PageResponse<PaymentResponse> search(String direction, String status, Long methodId, Long saleId,
                                                Long purchaseId, Long customerId, Long supplierId,
                                                LocalDate from, LocalDate to, int page, int size) {
        UserPrincipal user = SecurityUtils.currentUser();
        LocalDateTime start = DateRange.startOrNull(from);
        LocalDateTime end = DateRange.endOrNull(to);
        Specification<Payment> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            // Le vendeur ne consulte que ses propres opérations
            if (!user.isAdmin()) p.add(cb.equal(root.get("createdBy").get("id"), user.getId()));
            if (direction != null && !direction.isBlank())
                p.add(cb.equal(root.get("direction"), PaymentDirection.valueOf(direction)));
            if (status != null && !status.isBlank())
                p.add(cb.equal(root.get("status"), PaymentStatus.valueOf(status)));
            if (methodId != null) p.add(cb.equal(root.get("paymentMethod").get("id"), methodId));
            if (saleId != null) p.add(cb.equal(root.get("sale").get("id"), saleId));
            if (purchaseId != null) p.add(cb.equal(root.get("purchase").get("id"), purchaseId));
            if (customerId != null) p.add(cb.equal(root.get("customer").get("id"), customerId));
            if (supplierId != null) p.add(cb.equal(root.get("supplier").get("id"), supplierId));
            if (start != null) p.add(cb.greaterThanOrEqualTo(root.get("paymentDate"), start));
            if (end != null) p.add(cb.lessThan(root.get("paymentDate"), end));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(paymentRepository.findAll(spec, Pages.of(page, size, Sort.by(Sort.Direction.DESC, "id"))),
                PaymentResponse::from);
    }

    @Transactional(readOnly = true)
    public List<PaymentResponse> forSale(Long saleId) {
        return paymentRepository.findBySaleIdOrderByIdAsc(saleId).stream().map(PaymentResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public List<PaymentResponse> forPurchase(Long purchaseId) {
        return paymentRepository.findByPurchaseIdOrderByIdAsc(purchaseId).stream().map(PaymentResponse::from).toList();
    }

    /** Données du reçu de paiement (impression ticket). */
    @Transactional(readOnly = true)
    public ReceiptResponse receipt(Long id) {
        UserPrincipal user = SecurityUtils.currentUser();
        SecurityUtils.requirePermission(PermissionCodes.FACTURE_IMPRIMER, "Vous n'êtes pas autorisé à imprimer");
        Payment p = paymentRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Paiement", id));
        boolean own = p.getCreatedBy().getId().equals(user.getId())
                || (p.getSale() != null && p.getSale().getSeller().getId().equals(user.getId()));
        if (!user.isAdmin() && !own) {
            throw new ForbiddenOperationException("Vous ne pouvez consulter que vos propres opérations");
        }
        String ref = null;
        BigDecimal total = null, paid = null, balance = null;
        if (p.getSale() != null) {
            ref = p.getSale().getReference();
            total = p.getSale().getTotalAmount();
            paid = p.getSale().getAmountPaid();
            balance = p.getSale().getBalance();
        } else if (p.getPurchase() != null) {
            if (!user.isAdmin()) throw new ForbiddenOperationException("Accès refusé");
            ref = p.getPurchase().getReference();
            total = p.getPurchase().getTotalAmount();
            paid = p.getPurchase().getAmountPaid();
            balance = p.getPurchase().getBalance();
        }
        return new ReceiptResponse(settingsService.get(), PaymentResponse.from(p), ref, total, paid, balance,
                LocalDateTime.now());
    }

    /** Encaissements / décaissements par mode de paiement sur une période (administrateur). */
    @Transactional(readOnly = true)
    public List<MethodTotal> summary(LocalDate from, LocalDate to) {
        DateRange r = DateRange.of(from, to);
        return jdbcTemplate.query("""
                SELECT m.name, p.direction, COUNT(*) AS cnt, SUM(p.amount) AS total
                FROM payments p JOIN payment_methods m ON m.id = p.payment_method_id
                WHERE p.status = 'VALIDE' AND p.payment_date >= ? AND p.payment_date < ?
                GROUP BY m.name, p.direction ORDER BY p.direction, total DESC
                """, (rs, i) -> new MethodTotal(rs.getString(1), rs.getString(2), rs.getLong(3), rs.getBigDecimal(4)),
                r.start(), r.end());
    }

    // ------------------------------------------------------------------ modes de paiement

    @Transactional(readOnly = true)
    public List<PaymentMethodResponse> methods(Boolean activeOnly) {
        return methodRepository.findAllByOrderByIdAsc().stream()
                .filter(m -> !Boolean.TRUE.equals(activeOnly) || m.isActive())
                .map(PaymentMethodResponse::from).toList();
    }

    @Transactional
    public PaymentMethodResponse createMethod(PaymentMethodRequest req) {
        if (methodRepository.existsByCodeIgnoreCase(req.code())) {
            throw new BusinessException("Ce code de mode de paiement existe déjà");
        }
        PaymentMethod m = new PaymentMethod();
        m.setCode(req.code());
        m.setName(req.name().trim());
        m.setType(req.type());
        methodRepository.save(m);
        auditService.log("CREATION_MODE_PAIEMENT", "PAYMENT_METHOD", m.getId(), m.getName());
        return PaymentMethodResponse.from(m);
    }

    @Transactional
    public PaymentMethodResponse updateMethod(Long id, PaymentMethodRequest req) {
        PaymentMethod m = methodRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Mode de paiement", id));
        if (methodRepository.existsByCodeIgnoreCaseAndIdNot(req.code(), id)) {
            throw new BusinessException("Ce code de mode de paiement existe déjà");
        }
        m.setCode(req.code());
        m.setName(req.name().trim());
        m.setType(req.type());
        auditService.log("MODIFICATION_MODE_PAIEMENT", "PAYMENT_METHOD", id, m.getName());
        return PaymentMethodResponse.from(m);
    }

    @Transactional
    public PaymentMethodResponse setMethodActive(Long id, boolean active) {
        PaymentMethod m = methodRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Mode de paiement", id));
        m.setActive(active);
        auditService.log(active ? "ACTIVATION_MODE_PAIEMENT" : "DESACTIVATION_MODE_PAIEMENT", "PAYMENT_METHOD", id,
                m.getName());
        return PaymentMethodResponse.from(m);
    }

    // ------------------------------------------------------------------ utilitaires

    private Payment newPayment(PaymentDirection direction, PaymentRequest req, BigDecimal amount) {
        PaymentMethod method = methodRepository.findById(req.paymentMethodId())
                .filter(PaymentMethod::isActive)
                .orElseThrow(() -> new BusinessException("Mode de paiement invalide ou désactivé"));
        Payment p = new Payment();
        p.setReference(sequenceService.next(direction == PaymentDirection.ENCAISSEMENT
                ? SequenceService.PAYMENT_IN : SequenceService.PAYMENT_OUT));
        p.setDirection(direction);
        p.setPaymentMethod(method);
        p.setAmount(amount);
        p.setTransactionRef(req.transactionRef() == null || req.transactionRef().isBlank() ? null : req.transactionRef().trim());
        p.setNotes(req.notes());
        p.setCreatedBy(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        return p;
    }

    private static String truncate(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }
}
