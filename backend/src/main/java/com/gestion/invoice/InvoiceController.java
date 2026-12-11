package com.gestion.invoice;

import com.gestion.common.dto.PageResponse;
import com.gestion.invoice.InvoiceDtos.InvoiceResponse;
import com.gestion.invoice.InvoiceDtos.TicketResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;

/** Factures, avoirs et tickets : gérés et imprimés par l'administrateur (caisse). */
@RestController
@RequestMapping("/api/invoices")
@org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Factures")
public class InvoiceController {

    private final InvoiceService invoiceService;

    @GetMapping
    public PageResponse<InvoiceResponse> search(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return invoiceService.search(search, type, status, customerId, from, to, page, size);
    }

    @GetMapping("/{id}")
    public InvoiceResponse findById(@PathVariable Long id) {
        return invoiceService.findById(id);
    }

    @GetMapping("/{id}/ticket")
    @Operation(summary = "Données de la facture au format ticket (imprimante thermique 58/80 mm)")
    public TicketResponse ticket(@PathVariable Long id) {
        return invoiceService.ticket(id);
    }

    @PostMapping("/{id}/printed")
    @Operation(summary = "Enregistre une impression (les suivantes portent la mention DUPLICATA)")
    public InvoiceResponse printed(@PathVariable Long id) {
        return invoiceService.markPrinted(id);
    }
}
