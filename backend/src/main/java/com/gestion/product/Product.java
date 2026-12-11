package com.gestion.product;

import com.gestion.category.Category;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "products")
@Getter
@Setter
public class Product {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Référence interne (SKU). */
    @Column(nullable = false, unique = true, length = 50)
    private String sku;

    @Column(unique = true, length = 64)
    private String barcode;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(columnDefinition = "text")
    private String description;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "category_id")
    private Category category;

    /** Coût d'acquisition (coût moyen pondéré mis à jour à chaque réception). */
    @Column(name = "purchase_price", nullable = false, precision = 15, scale = 2)
    private BigDecimal purchasePrice = BigDecimal.ZERO;

    @Column(name = "sale_price", nullable = false, precision = 15, scale = 2)
    private BigDecimal salePrice = BigDecimal.ZERO;

    /** Stock disponible : modifié uniquement via des mouvements de stock (RG03, RG05, RG06). */
    @Column(nullable = false, precision = 15, scale = 3)
    private BigDecimal quantity = BigDecimal.ZERO;

    /** Quantité réservée par les commandes transmises à la caisse et non encore payées. */
    @Column(name = "reserved_quantity", nullable = false, precision = 15, scale = 3)
    private BigDecimal reservedQuantity = BigDecimal.ZERO;

    @Column(name = "min_stock", nullable = false, precision = 15, scale = 3)
    private BigDecimal minStock = BigDecimal.ZERO;

    @Column(nullable = false, length = 20)
    private String unit = "pièce";

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    void onCreate() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    /** Stock disponible à la vente = stock physique - réservations. */
    public BigDecimal getAvailableQuantity() {
        return quantity.subtract(reservedQuantity).max(BigDecimal.ZERO);
    }

    public boolean isLowStock() {
        return quantity.compareTo(minStock) <= 0;
    }
}
