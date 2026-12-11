package com.gestion.sale;

import com.gestion.common.dto.PageResponse;
import com.gestion.common.dto.ReasonRequest;
import com.gestion.sale.SaleDtos.CreateSaleRequest;
import com.gestion.sale.SaleDtos.SaleDetailResponse;
import com.gestion.sale.SaleDtos.SaleResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/sales")
@RequiredArgsConstructor
@Tag(name = "Ventes")
public class SaleController {

    private final SaleService saleService;

    @GetMapping
    @Operation(summary = "Historique des ventes (le vendeur ne voit que les siennes)")
    public PageResponse<SaleResponse> search(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String paymentStatus,
            @RequestParam(required = false) Long sellerId,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) Boolean cancelRequested,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return saleService.search(search, status, paymentStatus, sellerId, customerId, cancelRequested, from, to,
                page, size);
    }

    @GetMapping("/{id}")
    public SaleDetailResponse findById(@PathVariable Long id) {
        return saleService.findById(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Enregistre une vente : sortie de stock, paiements et facture automatiques")
    public SaleDetailResponse create(@Valid @RequestBody CreateSaleRequest request) {
        return saleService.create(request);
    }

    @PostMapping("/{id}/cancel")
    public SaleDetailResponse cancel(@PathVariable Long id, @Valid @RequestBody ReasonRequest request) {
        return saleService.cancel(id, request.reason());
    }

    @PostMapping("/{id}/cancel-request")
    public SaleDetailResponse requestCancel(@PathVariable Long id, @Valid @RequestBody ReasonRequest request) {
        return saleService.requestCancel(id, request.reason());
    }

    @PostMapping("/{id}/cancel-request/reject")
    @PreAuthorize("hasRole('ADMIN')")
    public SaleDetailResponse rejectCancelRequest(@PathVariable Long id, @Valid @RequestBody ReasonRequest request) {
        return saleService.rejectCancelRequest(id, request.reason());
    }
}
