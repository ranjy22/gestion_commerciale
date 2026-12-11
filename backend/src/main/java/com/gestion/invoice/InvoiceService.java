package com.gestion.invoice;

import com.gestion.audit.AuditService;
import com.gestion.common.SequenceService;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.ForbiddenOperationException;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.DateRange;
import com.gestion.common.util.Pages;
import com.gestion.invoice.Invoice.InvoiceStatus;
import com.gestion.invoice.Invoice.InvoiceType;
import com.gestion.invoice.InvoiceDtos.*;
import com.gestion.payment.Payment;
import com.gestion.payment.PaymentRepository;
import com.gestion.payment.PaymentStatus;
import com.gestion.sale.Sale;
import com.gestion.sale.SaleItem;
import com.gestion.security.SecurityUtils;
import com.gestion.security.UserPrincipal;
import com.gestion.settings.SettingsService;
import com.gestion.user.PermissionCodes;
import com.gestion.user.UserRepository;
import jakarta.persistence.criteria.Join;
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
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class InvoiceService {

    private final InvoiceRepository invoiceRepository;
    private final PaymentRepository paymentRepository;
    private final UserRepository userRepository;
    private final SequenceService sequenceService;
    private final SettingsService settingsService;
    private final AuditService auditService;

    /** Génération automatique de la facture à la validation de la vente. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Invoice createForSale(Sale sale) {
        Invoice inv = new Invoice();
        inv.setNumber(sequenceService.next(SequenceService.INVOICE));
        inv.setType(InvoiceType.FACTURE);
        inv.setSale(sale);
        inv.setTotalAmount(sale.getTotalAmount());
        inv.setCreatedBy(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        return invoiceRepository.save(inv);
    }

    /** Annulation d'une vente : la facture est annulée et un avoir est émis. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Invoice createCreditNote(Sale sale) {
        Invoice original = invoiceRepository.findFirstBySaleIdAndTypeOrderByIdAsc(sale.getId(), InvoiceType.FACTURE)
                .orElse(null);
        if (original != null) {
            original.setStatus(InvoiceStatus.ANNULEE);
        }
        Invoice avoir = new Invoice();
        avoir.setNumber(sequenceService.next(SequenceService.CREDIT_NOTE));
        avoir.setType(InvoiceType.AVOIR);
        avoir.setSale(sale);
        avoir.setOriginalInvoice(original);
        avoir.setTotalAmount(sale.getTotalAmount());
        avoir.setCreatedBy(userRepository.getReferenceById(SecurityUtils.currentUser().getId()));
        return invoiceRepository.save(avoir);
    }

    @Transactional(readOnly = true)
    public PageResponse<InvoiceResponse> search(String search, String type, String status, Long customerId,
                                                LocalDate from, LocalDate to, int page, int size) {
        UserPrincipal user = SecurityUtils.currentUser();
        LocalDateTime start = DateRange.startOrNull(from);
        LocalDateTime end = DateRange.endOrNull(to);
        Specification<Invoice> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            Join<Invoice, Sale> sale = root.join("sale");
            // Le vendeur ne voit que les factures de ses ventes ; caissier et administrateur voient tout
            if (!user.canUseCashDesk()) p.add(cb.equal(sale.get("seller").get("id"), user.getId()));
            if (search != null && !search.isBlank()) {
                String like = "%" + search.trim().toLowerCase() + "%";
                p.add(cb.or(cb.like(cb.lower(root.get("number")), like),
                        cb.like(cb.lower(sale.get("reference")), like)));
            }
            if (type != null && !type.isBlank()) p.add(cb.equal(root.get("type"), InvoiceType.valueOf(type)));
            if (status != null && !status.isBlank()) p.add(cb.equal(root.get("status"), InvoiceStatus.valueOf(status)));
            if (customerId != null) p.add(cb.equal(sale.get("customer").get("id"), customerId));
            if (start != null) p.add(cb.greaterThanOrEqualTo(root.get("issueDate"), start));
            if (end != null) p.add(cb.lessThan(root.get("issueDate"), end));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(invoiceRepository.findAll(spec, Pages.of(page, size, Sort.by(Sort.Direction.DESC, "id"))),
                InvoiceResponse::from);
    }

    @Transactional(readOnly = true)
    public InvoiceResponse findById(Long id) {
        return InvoiceResponse.from(getAccessible(id));
    }

    @Transactional(readOnly = true)
    public List<InvoiceResponse> forSale(Long saleId) {
        return invoiceRepository.findBySaleIdOrderByIdAsc(saleId).stream().map(InvoiceResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public TicketResponse ticket(Long id) {
        SecurityUtils.requirePermission(PermissionCodes.FACTURE_IMPRIMER, "Vous n'êtes pas autorisé à imprimer les factures");
        Invoice inv = getAccessible(id);
        Sale sale = inv.getSale();
        List<TicketLine> lines = new ArrayList<>();
        BigDecimal lineDiscounts = BigDecimal.ZERO;
        BigDecimal gross = BigDecimal.ZERO;
        for (SaleItem it : sale.getItems()) {
            lines.add(new TicketLine(it.getProductName(), it.getProductSku(), it.getQuantity(), it.getUnit(),
                    it.getUnitPrice(), it.getDiscountAmount(), it.getLineTotal()));
            lineDiscounts = lineDiscounts.add(it.getDiscountAmount());
            gross = gross.add(it.getLineTotal().add(it.getDiscountAmount()));
        }
        List<TicketPayment> payments = paymentRepository.findBySaleIdOrderByIdAsc(sale.getId()).stream()
                .filter(p -> p.getStatus() == PaymentStatus.VALIDE)
                .map(InvoiceService::toTicketPayment).toList();
        var customer = sale.getCustomer();
        return new TicketResponse(settingsService.get(), inv.getId(), inv.getNumber(), inv.getType().name(),
                inv.getStatus().name(), inv.getOriginalInvoice() != null ? inv.getOriginalInvoice().getNumber() : null,
                inv.getIssueDate(), sale.getReference(), sale.getSaleDate(), sale.getSeller().getFullName(),
                sale.getCashier() != null ? sale.getCashier().getFullName() : null,
                customer != null ? customer.getName() : null, customer != null ? customer.getPhone() : null,
                customer != null ? customer.getNif() : null, lines, gross, lineDiscounts, sale.getDiscountAmount(),
                sale.getTotalAmount(), sale.getAmountPaid(), sale.getBalance(), sale.getAmountTendered(),
                sale.getChangeDue(), payments, inv.getPrintCount() > 0, inv.getPrintCount(), sale.getCancelReason());
    }

    /** Appelé après chaque impression : compteur (mention DUPLICATA) + journalisation. */
    @Transactional
    public InvoiceResponse markPrinted(Long id) {
        SecurityUtils.requirePermission(PermissionCodes.FACTURE_IMPRIMER, "Vous n'êtes pas autorisé à imprimer les factures");
        Invoice inv = getAccessible(id);
        inv.setPrintCount(inv.getPrintCount() + 1);
        inv.setLastPrintedAt(LocalDateTime.now());
        auditService.log(inv.getPrintCount() > 1 ? "REIMPRESSION_FACTURE" : "IMPRESSION_FACTURE", "INVOICE", id,
                inv.getNumber() + " (impression n°" + inv.getPrintCount() + ")");
        return InvoiceResponse.from(inv);
    }

    private Invoice getAccessible(Long id) {
        Invoice inv = invoiceRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Facture", id));
        UserPrincipal user = SecurityUtils.currentUser();
        if (!user.canUseCashDesk() && !inv.getSale().getSeller().getId().equals(user.getId())) {
            throw new ForbiddenOperationException("Vous ne pouvez consulter que les factures de vos ventes");
        }
        return inv;
    }

    private static TicketPayment toTicketPayment(Payment p) {
        return new TicketPayment(p.getReference(), p.getPaymentMethod().getName(), p.getDirection().name(),
                p.getAmount(), p.getTransactionRef(), p.getPaymentDate());
    }
}
