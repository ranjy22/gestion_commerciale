package com.gestion.customer;

import com.gestion.common.dto.PageResponse;
import com.gestion.common.dto.StatusRequest;
import com.gestion.customer.CustomerDtos.CustomerRequest;
import com.gestion.customer.CustomerDtos.CustomerResponse;
import com.gestion.customer.CustomerDtos.CustomerSummary;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/customers")
@RequiredArgsConstructor
@Tag(name = "Clients")
public class CustomerController {

    private final CustomerService customerService;

    @GetMapping
    public PageResponse<CustomerResponse> search(@RequestParam(required = false) String search,
                                                 @RequestParam(required = false) Boolean active,
                                                 @RequestParam(defaultValue = "0") int page,
                                                 @RequestParam(defaultValue = "20") int size) {
        return customerService.search(search, active, page, size);
    }

    @GetMapping("/{id}")
    public CustomerResponse findById(@PathVariable Long id) {
        return customerService.findById(id);
    }

    /** Création autorisée au vendeur disposant de la permission CLIENT_CREER (contrôlée dans le service). */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CustomerResponse create(@Valid @RequestBody CustomerRequest request) {
        return customerService.create(request);
    }

    @PutMapping("/{id}")
    public CustomerResponse update(@PathVariable Long id, @Valid @RequestBody CustomerRequest request) {
        return customerService.update(id, request);
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("hasRole('ADMIN')")
    public CustomerResponse setStatus(@PathVariable Long id, @Valid @RequestBody StatusRequest request) {
        return customerService.setActive(id, request.active());
    }

    @GetMapping("/{id}/summary")
    @PreAuthorize("hasRole('ADMIN')")
    public CustomerSummary summary(@PathVariable Long id) {
        return customerService.summary(id);
    }

    @GetMapping("/debts")
    @PreAuthorize("hasRole('ADMIN')")
    public List<CustomerSummary> debts() {
        return customerService.debts();
    }
}
