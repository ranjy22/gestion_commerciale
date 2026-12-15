package com.gestion.purchase;

import com.gestion.product.Product;
import com.gestion.product.ProductPackaging;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;

@Entity
@Table(name = "purchase_items")
@Getter
@Setter
public class PurchaseItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "purchase_id")
    private Purchase purchase;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id")
    private Product product;

    @Column(name = "quantity_ordered", nullable = false, precision = 15, scale = 3)
    private BigDecimal quantityOrdered;

    @Column(name = "quantity_received", nullable = false, precision = 15, scale = 3)
    private BigDecimal quantityReceived = BigDecimal.ZERO;

    /** Prix d'achat historique. */
    @Column(name = "unit_price", nullable = false, precision = 15, scale = 2)
    private BigDecimal unitPrice;

    @Column(name = "line_total", nullable = false, precision = 15, scale = 2)
    private BigDecimal lineTotal;

    // ---- Achat au conditionnement : quantités et prix ci-dessus sont alors exprimés en
    // ---- conditionnements (ex. cartons) ; le stock reçoit quantité × packagingFactor.

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "packaging_id")
    private ProductPackaging packaging;

    @Column(name = "packaging_name", length = 30)
    private String packagingName;

    @Column(name = "packaging_factor", nullable = false, precision = 15, scale = 3)
    private BigDecimal packagingFactor = BigDecimal.ONE;

    public BigDecimal getRemainingQuantity() {
        return quantityOrdered.subtract(quantityReceived);
    }

    /** Unité d'achat : « Carton de 24 » ou l'unité de base du produit. */
    public String getPurchaseUnit() {
        return packagingName != null ? ProductPackaging.label(packagingName, packagingFactor) : product.getUnit();
    }
}
