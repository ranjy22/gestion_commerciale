package com.gestion.customer;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public final class CustomerDtos {

    private CustomerDtos() {
    }

    public record CustomerRequest(@NotBlank(message = "Le nom est obligatoire") @Size(max = 150) String name,
                                  @Size(max = 50) String phone,
                                  @Email(message = "Email invalide") @Size(max = 150) String email,
                                  @Size(max = 255) String address,
                                  @Size(max = 50) String nif,
                                  @Size(max = 50) String stat,
                                  String notes) {
    }

    public record CustomerResponse(Long id, String name, String phone, String email, String address, String nif,
                                   String stat, String notes, boolean active, LocalDateTime createdAt) {
        public static CustomerResponse from(Customer c) {
            return new CustomerResponse(c.getId(), c.getName(), c.getPhone(), c.getEmail(), c.getAddress(),
                    c.getNif(), c.getStat(), c.getNotes(), c.isActive(), c.getCreatedAt());
        }
    }

    /** Situation financière d'un client : total acheté, payé et reste dû (créance). */
    public record CustomerSummary(Long customerId, String name, long salesCount, BigDecimal totalPurchases,
                                  BigDecimal totalPaid, BigDecimal balanceDue) {
    }
}
