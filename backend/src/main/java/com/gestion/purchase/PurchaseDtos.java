package com.gestion.purchase;

import com.gestion.payment.PaymentDtos.PaymentResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class PurchaseDtos {

    private PurchaseDtos() {
    }

    public record PurchaseItemRequest(
            @NotNull(message = "Produit obligatoire") Long productId,
            /* Conditionnement acheté (carton…) : quantité et prix sont alors exprimés par conditionnement. */
            Long packagingId,
            @NotNull @DecimalMin(value = "0.001", message = "La quantité doit être positive") BigDecimal quantity,
            @NotNull @DecimalMin(value = "0", message = "Prix invalide") BigDecimal unitPrice) {
    }

    public record PurchaseRequest(
            @NotNull(message = "Le fournisseur est obligatoire") Long supplierId,
            LocalDate orderDate,
            LocalDate expectedDate,
            @Size(max = 2000) String notes,
            @NotEmpty(message = "La commande doit contenir au moins un produit")
            List<@Valid PurchaseItemRequest> items) {
    }

    public record ReceiveLine(@NotNull Long itemId,
                              @NotNull @DecimalMin(value = "0.001", message = "Quantité reçue invalide")
                              BigDecimal quantity) {
    }

    public record ReceiveRequest(@NotEmpty(message = "Aucune quantité réceptionnée") List<@Valid ReceiveLine> lines,
                                 @Size(max = 255) String notes) {
    }

    /** unit : unité d'achat (« Carton de 24 » ou unité de base) ; baseUnit : unité du stock. */
    public record PurchaseItemResponse(Long id, Long productId, String productName, String productSku, String unit,
                                       BigDecimal quantityOrdered, BigDecimal quantityReceived,
                                       BigDecimal quantityRemaining, BigDecimal unitPrice, BigDecimal lineTotal,
                                       Long packagingId, BigDecimal packagingFactor, String baseUnit) {
        public static PurchaseItemResponse from(PurchaseItem i) {
            return new PurchaseItemResponse(i.getId(), i.getProduct().getId(), i.getProduct().getName(),
                    i.getProduct().getSku(), i.getPurchaseUnit(), i.getQuantityOrdered(),
                    i.getQuantityReceived(), i.getRemainingQuantity(), i.getUnitPrice(), i.getLineTotal(),
                    i.getPackaging() != null ? i.getPackaging().getId() : null, i.getPackagingFactor(),
                    i.getProduct().getUnit());
        }
    }

    public record PurchaseResponse(Long id, String reference, Long supplierId, String supplierName, String status,
                                   LocalDate orderDate, LocalDate expectedDate, BigDecimal totalAmount,
                                   BigDecimal amountPaid, BigDecimal balance, String createdByName,
                                   LocalDateTime createdAt) {
        public static PurchaseResponse from(Purchase p) {
            return new PurchaseResponse(p.getId(), p.getReference(), p.getSupplier().getId(), p.getSupplier().getName(),
                    p.getStatus().name(), p.getOrderDate(), p.getExpectedDate(), p.getTotalAmount(),
                    p.getAmountPaid(), p.getBalance(), p.getCreatedBy().getFullName(), p.getCreatedAt());
        }
    }

    public record PurchaseDetailResponse(PurchaseResponse purchase, List<PurchaseItemResponse> items,
                                         List<PaymentResponse> payments, String notes, String validatedBy,
                                         LocalDateTime validatedAt, String cancelledBy, LocalDateTime cancelledAt,
                                         String cancelReason) {
    }
}
