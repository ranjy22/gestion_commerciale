package com.gestion.invoice;

import com.gestion.sale.Sale;
import com.gestion.settings.SettingsService.CompanySettingsDto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class InvoiceDtos {

    private InvoiceDtos() {
    }

    public record InvoiceResponse(Long id, String number, String type, String status, Long saleId,
                                  String saleReference, String customerName, String sellerName,
                                  LocalDateTime issueDate, BigDecimal totalAmount, BigDecimal amountPaid,
                                  BigDecimal balance, String originalInvoiceNumber, int printCount,
                                  LocalDateTime lastPrintedAt) {

        public static InvoiceResponse from(Invoice i) {
            Sale s = i.getSale();
            return new InvoiceResponse(i.getId(), i.getNumber(), i.getType().name(), i.getStatus().name(), s.getId(),
                    s.getReference(), s.getCustomer() != null ? s.getCustomer().getName() : null,
                    s.getSeller().getFullName(), i.getIssueDate(), i.getTotalAmount(), s.getAmountPaid(),
                    s.getBalance(), i.getOriginalInvoice() != null ? i.getOriginalInvoice().getNumber() : null,
                    i.getPrintCount(), i.getLastPrintedAt());
        }
    }

    public record TicketLine(String name, String sku, BigDecimal quantity, String unit, BigDecimal unitPrice,
                             BigDecimal discountAmount, BigDecimal lineTotal) {
    }

    public record TicketPayment(String reference, String method, String direction, BigDecimal amount,
                                String transactionRef, LocalDateTime date) {
    }

    /**
     * Toutes les données nécessaires à l'impression d'une facture sur ticket (58/80 mm) :
     * entreprise, numéro, date, produits, quantités, prix, remises, montants payés et restants.
     */
    public record TicketResponse(CompanySettingsDto company, Long invoiceId, String invoiceNumber, String type,
                                 String status, String originalInvoiceNumber, LocalDateTime issueDate,
                                 String saleReference, LocalDateTime saleDate, String sellerName, String cashierName,
                                 String customerName, String customerPhone, String customerNif,
                                 List<TicketLine> lines, BigDecimal subtotal, BigDecimal lineDiscounts,
                                 BigDecimal globalDiscount, BigDecimal totalAmount, BigDecimal amountPaid,
                                 BigDecimal balance, BigDecimal amountTendered, BigDecimal changeDue,
                                 List<TicketPayment> payments, boolean duplicate, int printCount,
                                 String cancelReason) {
    }
}
