package com.gestion.payment;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** Mode de paiement configurable (espèces, mobile money, banque...). */
@Entity
@Table(name = "payment_methods")
@Getter
@Setter
public class PaymentMethod {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 30)
    private String code;

    @Column(nullable = false, length = 100)
    private String name;

    /** ESPECES, MOBILE_MONEY, BANQUE, AUTRE */
    @Column(nullable = false, length = 20)
    private String type;

    @Column(nullable = false)
    private boolean active = true;
}
