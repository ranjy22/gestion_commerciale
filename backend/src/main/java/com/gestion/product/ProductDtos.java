package com.gestion.product;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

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
            @NotBlank @Size(max = 20) String unit,
            /* Conditionnements (gros) : liste complète. null = inchangés ; liste vide = tous supprimés. */
            List<@Valid PackagingRequest> packagings) {
    }

    /** Conditionnement : id renseigné pour modifier un conditionnement existant, absent pour en créer un. */
    public record PackagingRequest(
            Long id,
            @NotBlank(message = "Le nom du conditionnement est obligatoire") @Size(max = 30) String name,
            @NotNull @DecimalMin(value = "0.001", message = "Le nombre d'unités du conditionnement doit être positif")
            BigDecimal factor,
            @Size(max = 64) String barcode,
            @NotNull @DecimalMin(value = "0", message = "Prix du conditionnement invalide") BigDecimal salePrice,
            Boolean active) {
    }

    public record PackagingResponse(Long id, String name, BigDecimal factor, String label, String barcode,
                                    BigDecimal salePrice, boolean active) {
        public static PackagingResponse from(ProductPackaging pk) {
            return new PackagingResponse(pk.getId(), pk.getName(), pk.getFactor(), pk.getLabel(), pk.getBarcode(),
                    pk.getSalePrice(), pk.isActive());
        }
    }

    /**
     * Le prix d'achat (coût) n'est renvoyé qu'à l'administrateur : le vendeur ne voit
     * que le prix de vente et la disponibilité. Le vendeur ne reçoit que les conditionnements actifs.
     * scannedPackagingId : renseigné quand le produit a été trouvé par le code-barres d'un conditionnement.
     */
    public record ProductResponse(Long id, String sku, String barcode, String name, String description,
                                  Long categoryId, String categoryName, BigDecimal purchasePrice,
                                  BigDecimal salePrice, BigDecimal quantity, BigDecimal reservedQuantity,
                                  BigDecimal availableQuantity, BigDecimal minStock, String unit,
                                  boolean active, boolean lowStock, LocalDateTime createdAt,
                                  LocalDateTime updatedAt, List<PackagingResponse> packagings,
                                  Long scannedPackagingId) {

        public static ProductResponse from(Product p, boolean showCost) {
            return from(p, showCost, null);
        }

        public static ProductResponse from(Product p, boolean showCost, Long scannedPackagingId) {
            return new ProductResponse(p.getId(), p.getSku(), p.getBarcode(), p.getName(), p.getDescription(),
                    p.getCategory() != null ? p.getCategory().getId() : null,
                    p.getCategory() != null ? p.getCategory().getName() : null,
                    showCost ? p.getPurchasePrice() : null,
                    p.getSalePrice(), p.getQuantity(), p.getReservedQuantity(), p.getAvailableQuantity(), p.getMinStock(), p.getUnit(), p.isActive(), p.isLowStock(),
                    p.getCreatedAt(), p.getUpdatedAt(),
                    p.getPackagings().stream().filter(pk -> showCost || pk.isActive()).map(PackagingResponse::from).toList(),
                    scannedPackagingId);
        }
    }

    public record ImportResult(int created, int updated, java.util.List<String> errors) {
    }
}
