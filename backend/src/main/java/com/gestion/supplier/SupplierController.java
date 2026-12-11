package com.gestion.supplier;

import com.gestion.common.dto.PageResponse;
import com.gestion.common.dto.StatusRequest;
import com.gestion.supplier.SupplierDtos.SupplierRequest;
import com.gestion.supplier.SupplierDtos.SupplierResponse;
import com.gestion.supplier.SupplierDtos.SupplierSummary;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Fonctionnalités réservées à l'administrateur. */
@RestController
@RequestMapping("/api/suppliers")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Fournisseurs")
public class SupplierController {

    private final SupplierService supplierService;

    @GetMapping
    public PageResponse<SupplierResponse> search(@RequestParam(required = false) String search,
                                                 @RequestParam(required = false) Boolean active,
                                                 @RequestParam(defaultValue = "0") int page,
                                                 @RequestParam(defaultValue = "20") int size) {
        return supplierService.search(search, active, page, size);
    }

    @GetMapping("/{id}")
    public SupplierResponse findById(@PathVariable Long id) {
        return supplierService.findById(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SupplierResponse create(@Valid @RequestBody SupplierRequest request) {
        return supplierService.create(request);
    }

    @PutMapping("/{id}")
    public SupplierResponse update(@PathVariable Long id, @Valid @RequestBody SupplierRequest request) {
        return supplierService.update(id, request);
    }

    @PatchMapping("/{id}/status")
    public SupplierResponse setStatus(@PathVariable Long id, @Valid @RequestBody StatusRequest request) {
        return supplierService.setActive(id, request.active());
    }

    @GetMapping("/{id}/summary")
    public SupplierSummary summary(@PathVariable Long id) {
        return supplierService.summary(id);
    }

    @GetMapping("/debts")
    public List<SupplierSummary> debts() {
        return supplierService.debts();
    }
}
