package com.gestion.sale;

import com.gestion.product.Product;
import com.gestion.product.ProductPackaging;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;

/**
 * Ligne de vente. Le nom, la référence et les prix sont copiés au moment de la vente :
 * une modification ultérieure du produit ne change pas les anciennes factures.
 */
@Entity
@Table(name = "sale_items")
@Getter
@Setter
public class SaleItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "sale_id")
    private Sale sale;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id")
    private Product product;

    @Column(name = "product_name", nullable = false, length = 150)
    private String productName;

    @Column(name = "product_sku", nullable = false, length = 50)
    private String productSku;

    @Column(nullable = false, length = 20)
    private String unit;

    @Column(nullable = false, precision = 15, scale = 3)
    private BigDecimal quantity;

    @Column(name = "unit_price", nullable = false, precision = 15, scale = 2)
    private BigDecimal unitPrice;

    /** Coût unitaire au moment de la vente (calcul de la marge). */
    @Column(name = "unit_cost", nullable = false, precision = 15, scale = 2)
    private BigDecimal unitCost = BigDecimal.ZERO;

    @Column(name = "discount_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal discountAmount = BigDecimal.ZERO;

    @Column(name = "line_total", nullable = false, precision = 15, scale = 2)
    private BigDecimal lineTotal;

    // ---- Vente au conditionnement (gros). quantity reste en unités de base ; unitPrice est
    // ---- alors le prix d'un conditionnement et packagingQuantity le nombre de conditionnements.

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "packaging_id")
    private ProductPackaging packaging;

    @Column(name = "packaging_name", length = 30)
    private String packagingName;

    @Column(name = "packaging_factor", nullable = false, precision = 15, scale = 3)
    private BigDecimal packagingFactor = BigDecimal.ONE;

    @Column(name = "packaging_quantity", precision = 15, scale = 3)
    private BigDecimal packagingQuantity;

    public boolean isSoldByPackaging() {
        return packagingQuantity != null;
    }

    /** Quantité telle que vendue (conditionnements ou unités de base). */
    public BigDecimal getSoldQuantity() {
        return isSoldByPackaging() ? packagingQuantity : quantity;
    }

    /** Unité telle que vendue, ex. « Carton de 24 » ou « pièce ». */
    public String getSoldUnit() {
        return isSoldByPackaging() ? ProductPackaging.label(packagingName, packagingFactor) : unit;
    }
}
