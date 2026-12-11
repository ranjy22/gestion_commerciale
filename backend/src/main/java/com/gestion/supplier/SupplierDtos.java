package com.gestion.supplier;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public final class SupplierDtos {

    private SupplierDtos() {
    }

    public record SupplierRequest(@NotBlank(message = "Le nom est obligatoire") @Size(max = 150) String name,
                                  @Size(max = 150) String contactName,
                                  @Size(max = 50) String phone,
                                  @Email(message = "Email invalide") @Size(max = 150) String email,
                                  @Size(max = 255) String address,
                                  @Size(max = 50) String nif,
                                  @Size(max = 50) String stat,
                                  String notes) {
    }

    public record SupplierResponse(Long id, String name, String contactName, String phone, String email,
                                   String address, String nif, String stat, String notes, boolean active,
                                   LocalDateTime createdAt) {
        public static SupplierResponse from(Supplier s) {
            return new SupplierResponse(s.getId(), s.getName(), s.getContactName(), s.getPhone(), s.getEmail(),
                    s.getAddress(), s.getNif(), s.getStat(), s.getNotes(), s.isActive(), s.getCreatedAt());
        }
    }

    /** Situation fournisseur : total commandé (hors brouillons/annulés), payé et reste dû (dette). */
    public record SupplierSummary(Long supplierId, String name, long purchasesCount, BigDecimal totalPurchases,
                                  BigDecimal totalPaid, BigDecimal balanceDue) {
    }
}
