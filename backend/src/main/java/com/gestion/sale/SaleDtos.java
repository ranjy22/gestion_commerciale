package com.gestion.sale;

import com.gestion.invoice.InvoiceDtos.InvoiceResponse;
import com.gestion.payment.PaymentDtos.PaymentRequest;
import com.gestion.payment.PaymentDtos.PaymentResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class SaleDtos {

    private SaleDtos() {
    }

    public record SaleItemRequest(
            @NotNull(message = "Produit obligatoire") Long productId,
            @NotNull @DecimalMin(value = "0.001", message = "La quantité doit être positive") BigDecimal quantity,
            /* Prix unitaire : facultatif, prix catalogue par défaut (le modifier exige VENTE_MODIFIER_PRIX). */
            @DecimalMin(value = "0", message = "Prix invalide") BigDecimal unitPrice,
            @DecimalMin(value = "0", message = "Remise invalide") BigDecimal discountAmount) {
    }

    public record CreateSaleRequest(
            Long customerId,
            @NotEmpty(message = "Le panier est vide") List<@Valid SaleItemRequest> items,
            @DecimalMin(value = "0", message = "Remise invalide") BigDecimal discountAmount,
            List<@Valid PaymentRequest> payments,
            /* Somme remise par le client (espèces) : sert au calcul de la monnaie à rendre. */
            @DecimalMin(value = "0") BigDecimal amountTendered,
            @Size(max = 1000) String notes) {
    }

    public record SaleItemResponse(Long id, Long productId, String productName, String productSku, String unit,
                                   BigDecimal quantity, BigDecimal unitPrice, BigDecimal discountAmount,
                                   BigDecimal lineTotal) {
        public static SaleItemResponse from(SaleItem i) {
            return new SaleItemResponse(i.getId(), i.getProduct().getId(), i.getProductName(), i.getProductSku(),
                    i.getUnit(), i.getQuantity(), i.getUnitPrice(), i.getDiscountAmount(), i.getLineTotal());
        }
    }

    public record SaleResponse(Long id, String reference, LocalDateTime saleDate, String status,
                               String paymentStatus, Long customerId, String customerName, Long sellerId,
                               String sellerName, BigDecimal subtotal, BigDecimal discountAmount,
                               BigDecimal totalAmount, BigDecimal amountPaid, BigDecimal balance,
                               boolean cancelRequested) {
        public static SaleResponse from(Sale s) {
            return new SaleResponse(s.getId(), s.getReference(), s.getSaleDate(), s.getStatus().name(),
                    s.getPaymentStatus().name(), s.getCustomer() != null ? s.getCustomer().getId() : null,
                    s.getCustomer() != null ? s.getCustomer().getName() : null, s.getSeller().getId(),
                    s.getSeller().getFullName(), s.getSubtotal(), s.getDiscountAmount(), s.getTotalAmount(),
                    s.getAmountPaid(), s.getBalance(), s.isCancelRequested());
        }
    }

    public record SaleDetailResponse(SaleResponse sale, List<SaleItemResponse> items, List<PaymentResponse> payments,
                                     List<InvoiceResponse> invoices, BigDecimal amountTendered, BigDecimal changeDue,
                                     String notes, String cancelRequestReason, String cancelRequestedBy,
                                     LocalDateTime cancelRequestedAt, String cancelReason, String cancelledBy,
                                     LocalDateTime cancelledAt) {
    }
}
