package com.gestion.payment;

import com.gestion.common.dto.PageResponse;
import com.gestion.common.dto.ReasonRequest;
import com.gestion.common.dto.StatusRequest;
import com.gestion.payment.PaymentDtos.*;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

/** Paiements, reçus et modes de paiement : réservés à l'administrateur, qui tient la caisse. */
@RestController
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Paiements")
public class PaymentController {

    private final PaymentService paymentService;

    @GetMapping("/api/payments")
    public PageResponse<PaymentResponse> search(
            @RequestParam(required = false) String direction,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Long methodId,
            @RequestParam(required = false) Long saleId,
            @RequestParam(required = false) Long purchaseId,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) Long supplierId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return paymentService.search(direction, status, methodId, saleId, purchaseId, customerId, supplierId,
                from, to, page, size);
    }

    /** Encaissement ultérieur du solde d'une vente à crédit. */
    @PostMapping("/api/payments/sales/{saleId}")
    @ResponseStatus(HttpStatus.CREATED)
    public PaymentResponse collectForSale(@PathVariable Long saleId, @Valid @RequestBody PaymentRequest request) {
        return paymentService.collectForSale(saleId, request);
    }

    @PostMapping("/api/payments/purchases/{purchaseId}")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('ADMIN')")
    public PaymentResponse payPurchase(@PathVariable Long purchaseId, @Valid @RequestBody PaymentRequest request) {
        return paymentService.payPurchase(purchaseId, request);
    }

    @PostMapping("/api/payments/{id}/cancel")
    @PreAuthorize("hasRole('ADMIN')")
    public PaymentResponse cancel(@PathVariable Long id, @Valid @RequestBody ReasonRequest request) {
        return paymentService.cancel(id, request.reason());
    }

    @GetMapping("/api/payments/{id}/receipt")
    public ReceiptResponse receipt(@PathVariable Long id) {
        return paymentService.receipt(id);
    }

    @GetMapping("/api/payments/summary")
    @PreAuthorize("hasRole('ADMIN')")
    public List<MethodTotal> summary(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return paymentService.summary(from, to);
    }

    // ---------------------------------------------------------------- modes de paiement

    @GetMapping("/api/payment-methods")
    public List<PaymentMethodResponse> methods(@RequestParam(required = false) Boolean activeOnly) {
        return paymentService.methods(activeOnly);
    }

    @PostMapping("/api/payment-methods")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('ADMIN')")
    public PaymentMethodResponse createMethod(@Valid @RequestBody PaymentMethodRequest request) {
        return paymentService.createMethod(request);
    }

    @PutMapping("/api/payment-methods/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public PaymentMethodResponse updateMethod(@PathVariable Long id, @Valid @RequestBody PaymentMethodRequest request) {
        return paymentService.updateMethod(id, request);
    }

    @PatchMapping("/api/payment-methods/{id}/status")
    @PreAuthorize("hasRole('ADMIN')")
    public PaymentMethodResponse setMethodStatus(@PathVariable Long id, @Valid @RequestBody StatusRequest request) {
        return paymentService.setMethodActive(id, request.active());
    }
}
