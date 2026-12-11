package com.gestion.inventory;

import com.gestion.common.dto.PageResponse;
import com.gestion.inventory.StockDtos.*;
import com.gestion.product.ProductDtos.ProductResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

/**
 * Gestion globale du stock : réservée à l'administrateur.
 * Le vendeur consulte la disponibilité via /api/products.
 */
@RestController
@RequestMapping("/api/stock")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Stocks")
public class StockController {

    private final StockService stockService;

    @GetMapping("/movements")
    public PageResponse<StockMovementResponse> movements(
            @RequestParam(required = false) Long productId,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "30") int size) {
        return stockService.movements(productId, type, from, to, page, size);
    }

    @PostMapping("/adjustments")
    @ResponseStatus(HttpStatus.CREATED)
    public StockMovementResponse adjust(@Valid @RequestBody AdjustmentRequest request) {
        return stockService.adjust(request);
    }

    @PostMapping("/inventory")
    public InventoryResult inventory(@Valid @RequestBody InventoryRequest request) {
        return stockService.inventory(request);
    }

    @GetMapping("/alerts")
    public List<ProductResponse> alerts() {
        return stockService.alerts();
    }

    @GetMapping("/valuation")
    public StockValuation valuation() {
        return stockService.valuation();
    }
}
