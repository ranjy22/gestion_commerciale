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
            /* Conditionnement vendu (carton…) : absent = vente au détail dans l'unité de base. */
            Long packagingId,
            /* Quantité dans l'unité vendue : nombre de conditionnements si packagingId est renseigné. */
            @NotNull @DecimalMin(value = "0.001", message = "La quantité doit être positive") BigDecimal quantity,
            /* Prix de l'unité vendue : facultatif, prix catalogue (ou du conditionnement) par défaut ;
               le modifier exige VENTE_MODIFIER_PRIX. */
            @DecimalMin(value = "0", message = "Prix invalide") BigDecimal unitPrice,
            @DecimalMin(value = "0", message = "Remise invalide") BigDecimal discountAmount) {
    }

    /** Commande saisie par le vendeur (création ou modification). */
    public record OrderRequest(
            Long customerId,
            @NotEmpty(message = "Le panier est vide") List<@Valid SaleItemRequest> items,
            @DecimalMin(value = "0", message = "Remise invalide") BigDecimal discountAmount,
            @Size(max = 1000) String notes,
            /* true : la commande est transmise immédiatement à la caisse ; false : brouillon. */
            boolean submit) {
    }

    /** Encaissement par le caissier. */
    public record CheckoutRequest(
            /* Client : facultatif, obligatoire pour une vente à crédit. */
            Long customerId,
            List<@Valid PaymentRequest> payments,
            /* Somme remise par le client (espèces) : calcul de la monnaie à rendre. */
            @DecimalMin(value = "0") BigDecimal amountTendered) {
    }

    /**
     * quantity / unit : unités de base (stock). soldQuantity / soldUnit : ce qui a été vendu
     * (ex. 2 « Carton de 24 ») ; unitPrice est le prix de l'unité vendue.
     */
    public record SaleItemResponse(Long id, Long productId, String productName, String productSku, String unit,
                                   BigDecimal quantity, BigDecimal unitPrice, BigDecimal discountAmount,
                                   BigDecimal lineTotal, Long packagingId, String packagingName,
                                   BigDecimal packagingFactor, BigDecimal soldQuantity, String soldUnit) {
        public static SaleItemResponse from(SaleItem i) {
            return new SaleItemResponse(i.getId(), i.getProduct().getId(), i.getProductName(), i.getProductSku(),
                    i.getUnit(), i.getQuantity(), i.getUnitPrice(), i.getDiscountAmount(), i.getLineTotal(),
                    i.getPackaging() != null ? i.getPackaging().getId() : null, i.getPackagingName(),
                    i.getPackagingFactor(), i.getSoldQuantity(), i.getSoldUnit());
        }
    }

    public record SaleResponse(Long id, String reference, LocalDateTime saleDate, String status,
                               String paymentStatus, Long customerId, String customerName, String customerPhone,
                               Long sellerId,
                               String sellerName, Long cashierId, String cashierName, LocalDateTime submittedAt,
                               LocalDateTime takenAt, LocalDateTime paidAt, boolean stockReserved,
                               LocalDateTime reservationExpiresAt, BigDecimal subtotal, BigDecimal discountAmount,
                               BigDecimal totalAmount, BigDecimal amountPaid, BigDecimal balance,
                               int itemsCount, boolean cancelRequested) {
        public static SaleResponse from(Sale s) {
            return new SaleResponse(s.getId(), s.getReference(), s.getSaleDate(), s.getStatus().name(),
                    s.getPaymentStatus().name(), s.getCustomer() != null ? s.getCustomer().getId() : null,
                    s.getCustomer() != null ? s.getCustomer().getName() : null,
                    s.getCustomer() != null ? s.getCustomer().getPhone() : null, s.getSeller().getId(),
                    s.getSeller().getFullName(), s.getCashier() != null ? s.getCashier().getId() : null,
                    s.getCashier() != null ? s.getCashier().getFullName() : null, s.getSubmittedAt(),
                    s.getTakenAt(), s.getPaidAt(), s.isStockReserved(), s.getReservationExpiresAt(),
                    s.getSubtotal(), s.getDiscountAmount(), s.getTotalAmount(), s.getAmountPaid(), s.getBalance(),
                    s.getItems().size(), s.isCancelRequested());
        }
    }

    public record SaleDetailResponse(SaleResponse sale, List<SaleItemResponse> items, List<PaymentResponse> payments,
                                     List<InvoiceResponse> invoices, BigDecimal amountTendered, BigDecimal changeDue,
                                     String notes, String cancelRequestReason, String cancelRequestedBy,
                                     LocalDateTime cancelRequestedAt, String cancelReason, String cancelledBy,
                                     LocalDateTime cancelledAt) {
    }
}
