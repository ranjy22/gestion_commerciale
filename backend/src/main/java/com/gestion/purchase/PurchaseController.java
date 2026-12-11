package com.gestion.purchase;

import com.gestion.common.dto.PageResponse;
import com.gestion.common.dto.ReasonRequest;
import com.gestion.purchase.PurchaseDtos.*;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;

/** Approvisionnements : réservés à l'administrateur. */
@RestController
@RequestMapping("/api/purchases")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Achats")
public class PurchaseController {

    private final PurchaseService purchaseService;

    @GetMapping
    public PageResponse<PurchaseResponse> search(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Long supplierId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return purchaseService.search(search, status, supplierId, from, to, page, size);
    }

    @GetMapping("/{id}")
    public PurchaseDetailResponse findById(@PathVariable Long id) {
        return purchaseService.findById(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PurchaseDetailResponse create(@Valid @RequestBody PurchaseRequest request) {
        return purchaseService.create(request);
    }

    @PutMapping("/{id}")
    public PurchaseDetailResponse update(@PathVariable Long id, @Valid @RequestBody PurchaseRequest request) {
        return purchaseService.update(id, request);
    }

    @PostMapping("/{id}/submit")
    public PurchaseDetailResponse submit(@PathVariable Long id) {
        return purchaseService.submit(id);
    }

    @PostMapping("/{id}/validate")
    public PurchaseDetailResponse validate(@PathVariable Long id) {
        return purchaseService.validate(id);
    }

    @PostMapping("/{id}/receive")
    public PurchaseDetailResponse receive(@PathVariable Long id, @Valid @RequestBody ReceiveRequest request) {
        return purchaseService.receive(id, request);
    }

    @PostMapping("/{id}/cancel")
    public PurchaseDetailResponse cancel(@PathVariable Long id, @Valid @RequestBody ReasonRequest request) {
        return purchaseService.cancel(id, request.reason());
    }
}
