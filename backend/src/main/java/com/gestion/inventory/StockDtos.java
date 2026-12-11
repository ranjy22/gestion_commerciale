package com.gestion.inventory;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class StockDtos {

    private StockDtos() {
    }

    public record StockMovementResponse(Long id, Long productId, String productSku, String productName,
                                        String type, BigDecimal quantity, BigDecimal stockBefore,
                                        BigDecimal stockAfter, String reason, String referenceType,
                                        Long referenceId, String referenceLabel, String userName,
                                        LocalDateTime createdAt) {
        public static StockMovementResponse from(StockMovement m) {
            return new StockMovementResponse(m.getId(), m.getProduct().getId(), m.getProduct().getSku(),
                    m.getProduct().getName(), m.getType().name(), m.getQuantity(), m.getStockBefore(),
                    m.getStockAfter(), m.getReason(), m.getReferenceType(), m.getReferenceId(),
                    m.getReferenceLabel(), m.getUser().getFullName(), m.getCreatedAt());
        }
    }

    /** Ajustement manuel : toujours justifié (RG06). */
    public record AdjustmentRequest(
            @NotNull Long productId,
            @NotNull @Pattern(regexp = "AJUSTEMENT_ENTREE|AJUSTEMENT_SORTIE|RETOUR_CLIENT|RETOUR_FOURNISSEUR",
                    message = "Type d'ajustement invalide") String type,
            @NotNull @DecimalMin(value = "0.001", message = "La quantité doit être positive") BigDecimal quantity,
            @NotBlank(message = "La justification est obligatoire") @Size(max = 255) String reason) {
    }

    public record InventoryLine(@NotNull Long productId,
                                @NotNull @DecimalMin(value = "0", message = "Quantité comptée invalide")
                                BigDecimal countedQuantity) {
    }

    public record InventoryRequest(
            @NotBlank(message = "La justification est obligatoire") @Size(max = 255) String reason,
            @NotEmpty(message = "Aucune ligne d'inventaire") List<@Valid InventoryLine> lines) {
    }

    public record InventoryResult(int linesCounted, int adjustments, List<StockMovementResponse> movements) {
    }

    public record StockValuation(long productCount, BigDecimal totalQuantity, BigDecimal costValue,
                                 BigDecimal saleValue) {
    }
}
