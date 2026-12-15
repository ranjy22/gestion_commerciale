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
import com.gestion.product.ProductPackaging;
import com.gestion.product.ProductRepository;
import com.gestion.sale.SaleDtos.*;
import com.gestion.security.SecurityUtils;
import com.gestion.security.UserPrincipal;
import com.gestion.settings.SettingsService;
import com.gestion.user.PermissionCodes;
import com.gestion.user.UserRepository;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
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
 * Circuit de vente en deux temps :
 * <ol>
 *   <li>le VENDEUR saisit la commande et la transmet à la caisse (stock réservé) ;</li>
 *   <li>l'ADMINISTRATEUR (caisse) prend la commande en charge (verrou), encaisse, et le stock est décrémenté ;
 *       la facture (ticket) est alors générée.</li>
 * </ol>
 * Règles appliquées côté serveur : RG02 (prix), RG03/RG04 (stock), RG07 (vendeur), RG08 (calculs),
 * RG09 (solde), RG10 (annulations historisées) + traçabilité vendeur / caissier.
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
    private final SettingsService settingsService;
    private final AuditService auditService;

    // =================================================================== VENDEUR : commandes

    /** Création d'une commande (brouillon, ou transmise directement à la caisse si submit = true). */
    @Transactional
    public SaleDetailResponse createOrder(OrderRequest req) {
        UserPrincipal user = SecurityUtils.currentUser();
        Sale sale = new Sale();
        sale.setSeller(userRepository.getReferenceById(user.getId())); // RG07
        sale.setReference(sequenceService.next(SequenceService.ORDER));
        Map<Long, Product> products = lockProducts(req.items().stream().map(SaleItemRequest::productId).toList());
        fillOrder(sale, req, products);
        saleRepository.save(sale);
        auditService.log("CREATION_COMMANDE", "SALE", sale.getId(),
                sale.getReference() + " - total " + sale.getTotalAmount().toPlainString());
        if (req.submit()) {
            doSubmit(sale, products);
        }
        return toDetail(sale);
    }

    /**
     * Modification par le vendeur de sa propre commande tant qu'elle n'a pas été prise en charge
     * à la caisse (brouillon ou en attente). Le verrou de ligne garantit qu'une modification et une
     * prise en charge simultanées ne peuvent pas se chevaucher. La réservation est recalculée.
     */
    @Transactional
    public SaleDetailResponse updateOrder(Long id, OrderRequest req) {
        UserPrincipal user = SecurityUtils.currentUser();
        Sale sale = lock(id);
        requireOwnerOrAdmin(sale, user, "Vous ne pouvez modifier que vos propres commandes");
        if (sale.getStatus() == SaleStatus.EN_COURS_PAIEMENT) {
            throw new BusinessException(HttpStatus.CONFLICT,
                    "La commande est en cours d'encaissement : elle ne peut plus être modifiée");
        }
        if (sale.getStatus() != SaleStatus.BROUILLON && sale.getStatus() != SaleStatus.EN_ATTENTE) {
            throw new BusinessException("Une commande payée ou annulée ne peut plus être modifiée");
        }
        Set<Long> ids = new HashSet<>(req.items().stream().map(SaleItemRequest::productId).toList());
        sale.getItems().forEach(i -> ids.add(i.getProduct().getId()));
        Map<Long, Product> products = lockProducts(ids);
        boolean wasSubmitted = sale.getStatus() == SaleStatus.EN_ATTENTE;
        releaseReservation(sale, products);
        sale.getItems().clear();
        saleRepository.flush();
        fillOrder(sale, req, products);
        auditService.log("MODIFICATION_COMMANDE", "SALE", id,
                sale.getReference() + " - total " + sale.getTotalAmount().toPlainString());
        if (wasSubmitted || req.submit()) {
            sale.setStatus(SaleStatus.BROUILLON);
            doSubmit(sale, products);
        }
        return toDetail(sale);
    }

    /** Transmission à la caisse : la commande apparaît dans la file d'attente des caissiers. */
    @Transactional
    public SaleDetailResponse submit(Long id) {
        UserPrincipal user = SecurityUtils.currentUser();
        Sale sale = lock(id);
        requireOwnerOrAdmin(sale, user, "Vous ne pouvez transmettre que vos propres commandes");
        if (sale.getStatus() != SaleStatus.BROUILLON) {
            throw new BusinessException("Cette commande a déjà été transmise");
        }
        doSubmit(sale, lockProducts(itemProductIds(sale)));
        return toDetail(sale);
    }

    // =================================================================== CAISSE (administrateur) : encaissement

    /** File d'attente de la caisse (commandes transmises + en cours d'encaissement). */
    @Transactional(readOnly = true)
    public List<SaleResponse> queue() {
        requireCashDesk();
        return saleRepository.findQueue(List.of(SaleStatus.EN_ATTENTE, SaleStatus.EN_COURS_PAIEMENT)).stream()
                .map(SaleResponse::from).toList();
    }

    /**
     * Prise en charge par un caissier. Le verrou de ligne garantit qu'une seule prise en charge
     * réussit si deux administrateurs cliquent en même temps. Une commande laissée en cours par un
     * collègue peut être reprise explicitement (force = true) ; la reprise est historisée.
     */
    @Transactional
    public SaleDetailResponse take(Long id, boolean force) {
        UserPrincipal user = requireCashDesk();
        Sale sale = lock(id);
        String previous = null;
        if (sale.getStatus() == SaleStatus.EN_COURS_PAIEMENT) {
            boolean mine = sale.getCashier() != null && sale.getCashier().getId().equals(user.getId());
            if (mine) {
                return toDetail(sale);
            }
            if (!force) {
                throw new BusinessException(HttpStatus.CONFLICT, "Commande déjà prise en charge par "
                        + sale.getCashier().getFullName());
            }
            previous = sale.getCashier().getFullName();
        } else if (sale.getStatus() != SaleStatus.EN_ATTENTE) {
            throw new BusinessException(HttpStatus.CONFLICT,
                    "Cette commande n'est pas en attente d'encaissement (statut " + sale.getStatus() + ")");
        }
        sale.setStatus(SaleStatus.EN_COURS_PAIEMENT);
        sale.setCashier(userRepository.getReferenceById(user.getId()));
        sale.setTakenAt(LocalDateTime.now());
        if (previous != null) {
            auditService.log("REPRISE_COMMANDE", "SALE", id, sale.getReference() + " reprise à " + previous);
        } else {
            auditService.log("PRISE_EN_CHARGE_COMMANDE", "SALE", id, sale.getReference());
        }
        return toDetail(sale);
    }

    /** Remise de la commande dans la file d'attente (le caissier l'abandonne sans encaisser). */
    @Transactional
    public SaleDetailResponse release(Long id) {
        UserPrincipal user = requireCashDesk();
        Sale sale = lock(id);
        if (sale.getStatus() != SaleStatus.EN_COURS_PAIEMENT) {
            throw new BusinessException("Cette commande n'est pas en cours d'encaissement");
        }
        requireCurrentCashier(sale, user);
        sale.setStatus(SaleStatus.EN_ATTENTE);
        sale.setCashier(null);
        sale.setTakenAt(null);
        auditService.log("LIBERATION_COMMANDE", "SALE", id, sale.getReference());
        return toDetail(sale);
    }

    /**
     * Confirmation du paiement : seule cette étape transforme la commande en vente (PAYEE).
     * Le stock est décrémenté (sur lignes produits verrouillées), la réservation libérée,
     * les paiements enregistrés et la facture générée de façon atomique.
     */
    @Transactional
    public SaleDetailResponse checkout(Long id, CheckoutRequest req) {
        UserPrincipal user = requireCashDesk();
        Sale sale = lock(id);
        if (sale.getStatus() != SaleStatus.EN_COURS_PAIEMENT) {
            throw new BusinessException(HttpStatus.CONFLICT,
                    "La commande doit d'abord être prise en charge (statut actuel : " + sale.getStatus() + ")");
        }
        requireCurrentCashier(sale, user);

        if (req.customerId() != null) {
            Customer customer = customerRepository.findById(req.customerId())
                    .orElseThrow(() -> new ResourceNotFoundException("Client", req.customerId()));
            sale.setCustomer(customer);
        }

        List<PaymentRequest> payments = req.payments() == null ? List.of() : req.payments();
        BigDecimal paymentsTotal = payments.stream().map(p -> Money.of(p.amount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (paymentsTotal.compareTo(sale.getTotalAmount()) > 0) {
            throw new BusinessException("Le total des paiements dépasse le montant de la commande");
        }
        if (paymentsTotal.compareTo(sale.getTotalAmount()) < 0) {
            // vente à crédit / paiement partiel : décidé à la caisse par l'administrateur
            if (sale.getCustomer() == null) {
                throw new BusinessException("Sélectionnez un client pour une vente à crédit ou un paiement partiel");
            }
        }
        // Montant donné et monnaie rendue : toujours enregistrés pour figurer sur le ticket
        // (sans saisie, le client a donné exactement le montant encaissé et rien n'est rendu)
        BigDecimal tendered = req.amountTendered() != null && req.amountTendered().signum() > 0
                ? Money.of(req.amountTendered()) : Money.of(paymentsTotal);
        if (tendered.compareTo(paymentsTotal) < 0) {
            throw new BusinessException("Le montant donné par le client est inférieur au montant encaissé");
        }
        sale.setAmountTendered(tendered);
        sale.setChangeDue(tendered.subtract(paymentsTotal));

        // RG03 / RG04 : sortie de stock définitive au paiement
        Map<Long, Product> products = lockProducts(itemProductIds(sale));
        boolean reserved = sale.isStockReserved();
        releaseReservation(sale, products);
        if (!reserved) {
            // réservation expirée : on revérifie le stock disponible (hors réservations des autres commandes)
            Map<Long, BigDecimal> needed = new HashMap<>();
            sale.getItems().forEach(i -> needed.merge(i.getProduct().getId(), i.getQuantity(), BigDecimal::add));
            for (var e : needed.entrySet()) {
                Product p = products.get(e.getKey());
                if (p.getAvailableQuantity().compareTo(e.getValue()) < 0) {
                    throw new BusinessException(String.format(
                            "Stock insuffisant pour « %s » : disponible %s %s (la réservation de la commande a expiré)",
                            p.getName(), p.getAvailableQuantity().stripTrailingZeros().toPlainString(), p.getUnit()));
                }
            }
        }
        for (SaleItem item : sale.getItems()) {
            stockService.applyMovement(products.get(item.getProduct().getId()), StockMovementType.SORTIE_VENTE,
                    item.getQuantity().negate(), "Vente " + sale.getReference(), "VENTE", sale.getId(),
                    sale.getReference());
        }

        // Paiements : la commande doit être PAYEE avant d'enregistrer les encaissements
        sale.setStatus(SaleStatus.PAYEE);
        sale.setPaidAt(LocalDateTime.now());
        sale.setSaleDate(sale.getPaidAt());
        for (PaymentRequest p : payments) {
            paymentService.addSalePayment(sale, p);
        }
        sale.refreshPaymentStatus();
        sale.setCancelRequested(false);

        invoiceService.createForSale(sale);
        auditService.log("ENCAISSEMENT_COMMANDE", "SALE", sale.getId(), sale.getReference() + " - total "
                + sale.getTotalAmount().toPlainString() + ", payé " + sale.getAmountPaid().toPlainString()
                + " (vendeur " + sale.getSeller().getFullName() + ")");
        return toDetail(sale);
    }

    // =================================================================== annulation / remboursement

    /**
     * Annulation d'une commande non payée (la réservation de stock est libérée).
     * Vendeur : ses commandes en brouillon ou en attente. Caissier / administrateur : toute commande non payée.
     */
    @Transactional
    public SaleDetailResponse cancel(Long id, String reason) {
        UserPrincipal user = SecurityUtils.currentUser();
        Sale sale = lock(id);
        if (sale.getStatus() == SaleStatus.PAYEE) {
            throw new BusinessException("Une commande payée ne peut pas être annulée : elle doit être remboursée");
        }
        if (!sale.getStatus().isOpen()) {
            throw new BusinessException("Cette commande est déjà " + sale.getStatus().name().toLowerCase());
        }
        if (!user.canUseCashDesk()) {
            requireOwnerOrAdmin(sale, user, "Vous ne pouvez annuler que vos propres commandes");
            if (sale.getStatus() == SaleStatus.EN_COURS_PAIEMENT) {
                throw new BusinessException("La commande est en cours d'encaissement : adressez-vous au caissier");
            }
        } else if (sale.getStatus() == SaleStatus.EN_COURS_PAIEMENT) {
            requireCurrentCashier(sale, user);
        }
        releaseReservation(sale, lockProducts(itemProductIds(sale)));
        sale.setStatus(SaleStatus.ANNULEE);
        markCancelled(sale, user, reason);
        auditService.log("ANNULATION_COMMANDE", "SALE", id, sale.getReference() + " - " + reason);
        return toDetail(sale);
    }

    /**
     * Remboursement d'une vente payée (elle n'est jamais supprimée) : retour en stock,
     * remboursement des encaissements, facture annulée et avoir émis. Réservé à l'administrateur :
     * le vendeur, qui ne manipule pas l'argent, envoie une demande d'annulation.
     */
    @Transactional
    public SaleDetailResponse refund(Long id, String reason) {
        UserPrincipal user = SecurityUtils.currentUser();
        if (!user.isAdmin()) {
            throw new ForbiddenOperationException(
                    "Remboursement réservé à l'administrateur : envoyez une demande d'annulation");
        }
        Sale sale = lock(id);
        if (sale.getStatus() != SaleStatus.PAYEE) {
            throw new BusinessException("Seule une vente payée peut être remboursée");
        }
        Map<Long, Product> products = lockProducts(itemProductIds(sale));
        for (SaleItem item : sale.getItems()) {
            stockService.applyMovement(products.get(item.getProduct().getId()), StockMovementType.ANNULATION_VENTE,
                    item.getQuantity(), "Remboursement " + sale.getReference() + " : " + reason, "VENTE",
                    sale.getId(), sale.getReference());
        }
        for (Payment p : paymentRepository.findBySaleIdOrderByIdAsc(sale.getId())) {
            if (p.getStatus() == PaymentStatus.VALIDE && p.getDirection() == PaymentDirection.ENCAISSEMENT) {
                paymentService.refund(sale, p, reason);
            }
        }
        sale.setStatus(SaleStatus.REMBOURSEE);
        sale.setCancelRequested(false);
        markCancelled(sale, user, reason);
        invoiceService.createCreditNote(sale);
        auditService.log("REMBOURSEMENT_VENTE", "SALE", id, sale.getReference() + " - " + reason);
        return toDetail(sale);
    }

    /** Demande d'annulation / de remboursement par le vendeur, traitée par l'administrateur. */
    @Transactional
    public SaleDetailResponse requestCancel(Long id, String reason) {
        UserPrincipal user = SecurityUtils.currentUser();
        Sale sale = lock(id);
        requireOwnerOrAdmin(sale, user, "Vous ne pouvez agir que sur vos propres ventes");
        if (sale.getStatus() != SaleStatus.PAYEE) {
            throw new BusinessException("La demande d'annulation concerne une vente déjà payée");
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
        Sale sale = lock(id);
        if (!sale.isCancelRequested()) {
            throw new BusinessException("Aucune demande d'annulation en attente pour cette vente");
        }
        sale.setCancelRequested(false);
        auditService.log("REFUS_ANNULATION_VENTE", "SALE", id, sale.getReference() + " - " + reason);
        return toDetail(sale);
    }

    /**
     * Libère la réservation d'une commande restée trop longtemps en attente. La commande reste
     * dans la file : à l'encaissement, le stock disponible sera revérifié.
     */
    @Transactional
    public boolean expireReservation(Long id) {
        Sale sale = lock(id);
        if (sale.getStatus() != SaleStatus.EN_ATTENTE || !sale.isStockReserved()
                || sale.getReservationExpiresAt() == null || sale.getReservationExpiresAt().isAfter(LocalDateTime.now())) {
            return false;
        }
        releaseReservation(sale, lockProducts(itemProductIds(sale)));
        auditService.log(null, "système", "EXPIRATION_RESERVATION", "SALE", id, sale.getReference());
        return true;
    }

    // =================================================================== consultation

    @Transactional(readOnly = true)
    public PageResponse<SaleResponse> search(String search, String status, String paymentStatus, Long sellerId,
                                             Long cashierId, Long customerId, Boolean cancelRequested,
                                             LocalDate from, LocalDate to, int page, int size) {
        UserPrincipal user = SecurityUtils.currentUser();
        // Le vendeur ne consulte que ses propres commandes ; caissier et administrateur voient tout
        Long seller = user.canUseCashDesk() ? sellerId : user.getId();
        LocalDateTime start = DateRange.startOrNull(from);
        LocalDateTime end = DateRange.endOrNull(to);
        Specification<Sale> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (seller != null) p.add(cb.equal(root.get("seller").get("id"), seller));
            if (cashierId != null) p.add(cb.equal(root.get("cashier").get("id"), cashierId));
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
        Sale sale = saleRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Commande", id));
        UserPrincipal user = SecurityUtils.currentUser();
        if (!user.canUseCashDesk() && !sale.getSeller().getId().equals(user.getId())) {
            throw new ForbiddenOperationException("Vous ne pouvez consulter que vos propres commandes");
        }
        return toDetail(sale);
    }

    // =================================================================== utilitaires

    /** Calcule les lignes et montants (RG02, RG08). Les produits doivent être verrouillés. */
    private void fillOrder(Sale sale, OrderRequest req, Map<Long, Product> products) {
        Customer customer = null;
        if (req.customerId() != null) {
            customer = customerRepository.findById(req.customerId())
                    .orElseThrow(() -> new ResourceNotFoundException("Client", req.customerId()));
            if (!customer.isActive()) throw new BusinessException("Ce client est désactivé");
        }
        sale.setCustomer(customer);
        sale.setNotes(req.notes());

        BigDecimal subtotal = BigDecimal.ZERO;
        for (SaleItemRequest line : req.items()) {
            Product p = products.get(line.productId());
            if (p == null) throw new ResourceNotFoundException("Produit", line.productId());
            if (!p.isActive()) throw new BusinessException("Le produit « " + p.getName() + " » n'est plus en vente");
            // Vente en gros : au conditionnement (carton…) à son propre prix ; le stock est en unités de base
            ProductPackaging packaging = null;
            if (line.packagingId() != null) {
                packaging = p.findPackaging(line.packagingId())
                        .orElseThrow(() -> new BusinessException("Conditionnement inconnu pour « " + p.getName() + " »"));
                if (!packaging.isActive()) {
                    throw new BusinessException("Le conditionnement « " + packaging.getLabel() + " » de « "
                            + p.getName() + " » n'est plus en vente");
                }
            }
            BigDecimal catalogPrice = packaging != null ? packaging.getSalePrice() : p.getSalePrice();
            BigDecimal price = line.unitPrice() == null ? catalogPrice : Money.of(line.unitPrice());
            if (price.compareTo(catalogPrice) != 0) {
                SecurityUtils.requirePermission(PermissionCodes.VENTE_MODIFIER_PRIX,
                        "Vous n'êtes pas autorisé à modifier le prix de vente (" + p.getName() + ")");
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
            if (packaging != null) {
                item.setPackaging(packaging);
                item.setPackagingName(packaging.getName());
                item.setPackagingFactor(packaging.getFactor());
                item.setPackagingQuantity(line.quantity());
                item.setQuantity(line.quantity().multiply(packaging.getFactor()).setScale(3, RoundingMode.HALF_UP));
            } else {
                item.setQuantity(line.quantity());
            }
            item.setUnitPrice(price);
            item.setUnitCost(p.getPurchasePrice());
            item.setDiscountAmount(discount);
            item.setLineTotal(gross.subtract(discount));
            sale.addItem(item);
            subtotal = subtotal.add(item.getLineTotal());
        }
        BigDecimal globalDiscount = Money.of(req.discountAmount());
        if (globalDiscount.signum() > 0) {
            SecurityUtils.requirePermission(PermissionCodes.VENTE_REMISE, "Vous n'êtes pas autorisé à accorder des remises");
        }
        if (globalDiscount.compareTo(subtotal) > 0) {
            throw new BusinessException("La remise globale dépasse le montant de la commande");
        }
        sale.setSubtotal(Money.of(subtotal));
        sale.setDiscountAmount(globalDiscount);
        sale.setTotalAmount(Money.of(subtotal.subtract(globalDiscount)));
        sale.refreshPaymentStatus();
    }

    /** Transmet la commande à la caisse et réserve le stock (RG04 contrôlé sur le stock disponible). */
    private void doSubmit(Sale sale, Map<Long, Product> products) {
        for (SaleItem item : sale.getItems()) {
            stockService.reserve(products.get(item.getProduct().getId()), item.getQuantity());
        }
        LocalDateTime now = LocalDateTime.now();
        sale.setStockReserved(true);
        sale.setReservationExpiresAt(now.plusMinutes(settingsService.getEntity().getReservationMinutes()));
        sale.setStatus(SaleStatus.EN_ATTENTE);
        sale.setSubmittedAt(now);
        sale.setSaleDate(now);
        auditService.log("TRANSMISSION_COMMANDE", "SALE", sale.getId(), sale.getReference() + " transmise à la caisse");
    }

    private void releaseReservation(Sale sale, Map<Long, Product> products) {
        if (!sale.isStockReserved()) return;
        for (SaleItem item : sale.getItems()) {
            stockService.release(products.get(item.getProduct().getId()), item.getQuantity());
        }
        sale.setStockReserved(false);
        sale.setReservationExpiresAt(null);
    }

    /** Verrouille les produits dans l'ordre des identifiants (évite les interblocages). */
    private Map<Long, Product> lockProducts(Collection<Long> ids) {
        Set<Long> unique = new HashSet<>(ids);
        Map<Long, Product> map = productRepository.findAllByIdForUpdate(unique).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        if (map.size() != unique.size()) {
            throw new BusinessException("Un ou plusieurs produits de la commande sont introuvables");
        }
        return map;
    }

    private static Set<Long> itemProductIds(Sale sale) {
        return sale.getItems().stream().map(i -> i.getProduct().getId()).collect(Collectors.toSet());
    }

    private Sale lock(Long id) {
        return saleRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("Commande", id));
    }

    private void markCancelled(Sale sale, UserPrincipal user, String reason) {
        sale.setCancelReason(reason);
        sale.setCancelledAt(LocalDateTime.now());
        sale.setCancelledBy(userRepository.getReferenceById(user.getId()));
    }

    private static UserPrincipal requireCashDesk() {
        UserPrincipal user = SecurityUtils.currentUser();
        if (!user.canUseCashDesk()) {
            throw new ForbiddenOperationException("La caisse est réservée à l'administrateur");
        }
        return user;
    }

    /**
     * Seul celui qui a pris la commande en charge peut l'encaisser, la libérer ou l'annuler.
     * Tous ceux qui tiennent la caisse étant administrateurs, aucune exception n'est faite pour
     * le rôle : pour débloquer une commande laissée par un collègue, il faut d'abord la reprendre
     * explicitement (take avec force = true), opération historisée.
     */
    private static void requireCurrentCashier(Sale sale, UserPrincipal user) {
        boolean mine = sale.getCashier() != null && sale.getCashier().getId().equals(user.getId());
        if (!mine) {
            throw new BusinessException(HttpStatus.CONFLICT, "Commande prise en charge par "
                    + (sale.getCashier() != null ? sale.getCashier().getFullName() : "un autre administrateur")
                    + " : reprenez-la d'abord pour l'encaisser");
        }
    }

    private static void requireOwnerOrAdmin(Sale sale, UserPrincipal user, String message) {
        if (!user.isAdmin() && !sale.getSeller().getId().equals(user.getId())) {
            throw new ForbiddenOperationException(message);
        }
    }

    private SaleDetailResponse toDetail(Sale s) {
        return new SaleDetailResponse(SaleResponse.from(s),
                s.getItems().stream().map(SaleItemResponse::from).toList(),
                s.getId() == null ? List.of() : paymentService.forSale(s.getId()),
                s.getId() == null ? List.of() : invoiceService.forSale(s.getId()),
                s.getAmountTendered(), s.getChangeDue(), s.getNotes(), s.getCancelRequestReason(),
                s.getCancelRequestedBy() != null ? s.getCancelRequestedBy().getFullName() : null,
                s.getCancelRequestedAt(), s.getCancelReason(),
                s.getCancelledBy() != null ? s.getCancelledBy().getFullName() : null, s.getCancelledAt());
    }
}
