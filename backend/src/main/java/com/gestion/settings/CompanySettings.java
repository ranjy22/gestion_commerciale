package com.gestion.settings;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

/** Informations de l'entreprise (une seule ligne, id = 1) imprimées sur les tickets. */
@Entity
@Table(name = "company_settings")
@Getter
@Setter
public class CompanySettings {

    public static final long SINGLE_ID = 1L;

    @Id
    private Long id = SINGLE_ID;

    @Column(nullable = false, length = 150)
    private String name;

    private String address;
    private String phone;
    private String email;
    private String nif;
    private String stat;
    private String rcs;

    @Column(name = "currency_code", nullable = false, length = 10)
    private String currencyCode = "MGA";

    @Column(name = "currency_symbol", nullable = false, length = 10)
    private String currencySymbol = "Ar";

    /** Largeur du papier de l'imprimante ticket : 58 ou 80 mm. */
    @Column(name = "ticket_width_mm", nullable = false)
    private Integer ticketWidthMm = 80;

    @Column(name = "ticket_header")
    private String ticketHeader;

    @Column(name = "ticket_footer")
    private String ticketFooter;

    /** Durée (minutes) pendant laquelle le stock d'une commande transmise reste réservé. */
    @Column(name = "reservation_minutes", nullable = false)
    private Integer reservationMinutes = 30;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt = LocalDateTime.now();

    @PreUpdate
    void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
