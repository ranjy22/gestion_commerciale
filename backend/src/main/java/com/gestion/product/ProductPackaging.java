package com.gestion.product;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;

/**
 * Conditionnement d'un produit (carton, paquet…) : regroupe {@code factor} unités de base
 * et a son propre prix de vente (prix de gros). Le stock, lui, reste compté en unités de base.
 */
@Entity
@Table(name = "product_packagings")
@Getter
@Setter
public class ProductPackaging {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id")
    private Product product;

    @Column(nullable = false, length = 30)
    private String name;

    /** Nombre d'unités de base contenues dans le conditionnement (ex. 24 pièces). */
    @Column(nullable = false, precision = 15, scale = 3)
    private BigDecimal factor;

    @Column(unique = true, length = 64)
    private String barcode;

    /** Prix de vente du conditionnement entier. */
    @Column(name = "sale_price", nullable = false, precision = 15, scale = 2)
    private BigDecimal salePrice = BigDecimal.ZERO;

    @Column(nullable = false)
    private boolean active = true;

    /** Libellé affiché sur les lignes et le ticket, ex. « Carton de 24 ». */
    public String getLabel() {
        return label(name, factor);
    }

    public static String label(String name, BigDecimal factor) {
        return name + " de " + factor.stripTrailingZeros().toPlainString();
    }
}
