package com.gestion.product;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public final class ProductDtos {

    private ProductDtos() {
    }

    public record ProductRequest(
            @NotBlank(message = "La référence (SKU) est obligatoire") @Size(max = 50) String sku,
            @Size(max = 64) String barcode,
            @NotBlank(message = "Le nom est obligatoire") @Size(max = 150) String name,
            String description,
            Long categoryId,
            @NotNull @DecimalMin(value = "0", message = "Prix d'achat invalide") BigDecimal purchasePrice,
            @NotNull @DecimalMin(value = "0", message = "Prix de vente invalide") BigDecimal salePrice,
            /* Stock initial : pris en compte uniquement à la création (mouvement STOCK_INITIAL). */
            @DecimalMin(value = "0", message = "Quantité initiale invalide") BigDecimal initialQuantity,
            @NotNull @DecimalMin(value = "0") BigDecimal minStock,
            @NotBlank @Size(max = 20) String unit) {
    }

    /**
     * Le prix d'achat (coût) n'est renvoyé qu'à l'administrateur : le vendeur ne voit
     * que le prix de vente et la disponibilité.
     */
    public record ProductResponse(Long id, String sku, String barcode, String name, String description,
                                  Long categoryId, String categoryName, BigDecimal purchasePrice,
                                  BigDecimal salePrice, BigDecimal quantity, BigDecimal reservedQuantity,
                                  BigDecimal availableQuantity, BigDecimal minStock, String unit,
                                  boolean active, boolean lowStock, LocalDateTime createdAt,
                                  LocalDateTime updatedAt) {

        public static ProductResponse from(Product p, boolean showCost) {
            return new ProductResponse(p.getId(), p.getSku(), p.getBarcode(), p.getName(), p.getDescription(),
                    p.getCategory() != null ? p.getCategory().getId() : null,
                    p.getCategory() != null ? p.getCategory().getName() : null,
                    showCost ? p.getPurchasePrice() : null,
                    p.getSalePrice(), p.getQuantity(), p.getReservedQuantity(), p.getAvailableQuantity(), p.getMinStock(), p.getUnit(), p.isActive(), p.isLowStock(),
                    p.getCreatedAt(), p.getUpdatedAt());
        }
    }

    public record ImportResult(int created, int updated, java.util.List<String> errors) {
    }
}
