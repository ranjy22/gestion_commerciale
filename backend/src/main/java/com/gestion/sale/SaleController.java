package com.gestion.sale;

import com.gestion.common.dto.PageResponse;
import com.gestion.common.dto.ReasonRequest;
import com.gestion.sale.SaleDtos.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/sales")
@RequiredArgsConstructor
@Tag(name = "Commandes et ventes")
public class SaleController {

    private final SaleService saleService;

    // ------------------------------------------------------------- consultation

    @GetMapping
    @Operation(summary = "Commandes / ventes (le vendeur ne voit que les siennes)")
    public PageResponse<SaleResponse> search(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String paymentStatus,
            @RequestParam(required = false) Long sellerId,
            @RequestParam(required = false) Long cashierId,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) Boolean cancelRequested,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return saleService.search(search, status, paymentStatus, sellerId, cashierId, customerId, cancelRequested,
                from, to, page, size);
    }

    @GetMapping("/{id}")
    public SaleDetailResponse findById(@PathVariable Long id) {
        return saleService.findById(id);
    }

    // ------------------------------------------------------------- vendeur : prise de commande

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Crée une commande (submit=true : transmise directement à la caisse)")
    public SaleDetailResponse create(@Valid @RequestBody OrderRequest request) {
        return saleService.createOrder(request);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Modifie une commande en brouillon (ou transmise, avec la permission COMMANDE_MODIFIER)")
    public SaleDetailResponse update(@PathVariable Long id, @Valid @RequestBody OrderRequest request) {
        return saleService.updateOrder(id, request);
    }

    @PostMapping("/{id}/submit")
    @Operation(summary = "Transmet la commande à la caisse (réservation du stock)")
    public SaleDetailResponse submit(@PathVariable Long id) {
        return saleService.submit(id);
    }

    // ------------------------------------------------------------- caisse

    @GetMapping("/queue")
    @PreAuthorize("hasAnyRole('ADMIN', 'CAISSIER')")
    @Operation(summary = "File d'attente de la caisse (EN_ATTENTE et EN_COURS_PAIEMENT)")
    public List<SaleResponse> queue() {
        return saleService.queue();
    }

    @PostMapping("/{id}/take")
    @PreAuthorize("hasAnyRole('ADMIN', 'CAISSIER')")
    @Operation(summary = "Prise en charge par le caissier (empêche le double encaissement)")
    public SaleDetailResponse take(@PathVariable Long id, @RequestParam(defaultValue = "false") boolean force) {
        return saleService.take(id, force);
    }

    @PostMapping("/{id}/release")
    @PreAuthorize("hasAnyRole('ADMIN', 'CAISSIER')")
    @Operation(summary = "Remet la commande dans la file d'attente")
    public SaleDetailResponse release(@PathVariable Long id) {
        return saleService.release(id);
    }

    @PostMapping("/{id}/checkout")
    @PreAuthorize("hasAnyRole('ADMIN', 'CAISSIER')")
    @Operation(summary = "Confirme le paiement : vente PAYEE, stock décrémenté, ticket généré")
    public SaleDetailResponse checkout(@PathVariable Long id, @Valid @RequestBody CheckoutRequest request) {
        return saleService.checkout(id, request);
    }

    // ------------------------------------------------------------- annulation / remboursement

    @PostMapping("/{id}/cancel")
    @Operation(summary = "Annule une commande non payée (libère le stock réservé)")
    public SaleDetailResponse cancel(@PathVariable Long id, @Valid @RequestBody ReasonRequest request) {
        return saleService.cancel(id, request.reason());
    }

    @PostMapping("/{id}/refund")
    @Operation(summary = "Rembourse une vente payée (retour en stock, remboursement, avoir)")
    public SaleDetailResponse refund(@PathVariable Long id, @Valid @RequestBody ReasonRequest request) {
        return saleService.refund(id, request.reason());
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
