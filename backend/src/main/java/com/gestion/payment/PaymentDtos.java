package com.gestion.payment;

import com.gestion.settings.SettingsService.CompanySettingsDto;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public final class PaymentDtos {

    private PaymentDtos() {
    }

    public record PaymentRequest(@NotNull(message = "Le mode de paiement est obligatoire") Long paymentMethodId,
                                 @NotNull @DecimalMin(value = "0.01", message = "Le montant doit être positif")
                                 BigDecimal amount,
                                 @Size(max = 100) String transactionRef,
                                 @Size(max = 255) String notes) {
    }

    public record PaymentResponse(Long id, String reference, String direction, String status,
                                  Long saleId, String saleReference, Long purchaseId, String purchaseReference,
                                  Long customerId, String customerName, Long supplierId, String supplierName,
                                  Long paymentMethodId, String paymentMethodName, String paymentMethodType,
                                  BigDecimal amount, LocalDateTime paymentDate, String transactionRef, String notes,
                                  String createdByName, String cancelReason, LocalDateTime cancelledAt) {

        public static PaymentResponse from(Payment p) {
            return new PaymentResponse(p.getId(), p.getReference(), p.getDirection().name(), p.getStatus().name(),
                    p.getSale() != null ? p.getSale().getId() : null,
                    p.getSale() != null ? p.getSale().getReference() : null,
                    p.getPurchase() != null ? p.getPurchase().getId() : null,
                    p.getPurchase() != null ? p.getPurchase().getReference() : null,
                    p.getCustomer() != null ? p.getCustomer().getId() : null,
                    p.getCustomer() != null ? p.getCustomer().getName() : null,
                    p.getSupplier() != null ? p.getSupplier().getId() : null,
                    p.getSupplier() != null ? p.getSupplier().getName() : null,
                    p.getPaymentMethod().getId(), p.getPaymentMethod().getName(), p.getPaymentMethod().getType(),
                    p.getAmount(), p.getPaymentDate(), p.getTransactionRef(), p.getNotes(),
                    p.getCreatedBy().getFullName(), p.getCancelReason(), p.getCancelledAt());
        }
    }

    public record PaymentMethodRequest(
            @NotBlank @Size(max = 30) @Pattern(regexp = "^[A-Z0-9_]+$", message = "Code : majuscules, chiffres et _")
            String code,
            @NotBlank @Size(max = 100) String name,
            @NotBlank @Pattern(regexp = "ESPECES|MOBILE_MONEY|BANQUE|AUTRE", message = "Type invalide") String type) {
    }

    public record PaymentMethodResponse(Long id, String code, String name, String type, boolean active) {
        public static PaymentMethodResponse from(PaymentMethod m) {
            return new PaymentMethodResponse(m.getId(), m.getCode(), m.getName(), m.getType(), m.isActive());
        }
    }

    /** Données d'un reçu de paiement imprimé sur ticket. */
    public record ReceiptResponse(CompanySettingsDto company, PaymentResponse payment, String documentReference,
                                  BigDecimal documentTotal, BigDecimal totalPaid, BigDecimal balance,
                                  LocalDateTime printedAt) {
    }

    public record MethodTotal(String paymentMethod, String direction, long count, BigDecimal total) {
    }
}
