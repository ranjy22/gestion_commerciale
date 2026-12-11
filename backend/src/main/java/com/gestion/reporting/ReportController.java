package com.gestion.reporting;

import com.gestion.reporting.ReportDtos.AdminDashboard;
import com.gestion.reporting.ReportDtos.CashierDashboard;
import com.gestion.reporting.ReportDtos.SalesReport;
import com.gestion.reporting.ReportDtos.SellerDashboard;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/reports")
@RequiredArgsConstructor
@Tag(name = "Tableaux de bord et rapports")
public class ReportController {

    private final ReportService reportService;

    /** RG11 : les indicateurs financiers globaux sont réservés à l'administrateur. */
    @GetMapping("/dashboard/admin")
    @PreAuthorize("hasRole('ADMIN')")
    public AdminDashboard adminDashboard(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return reportService.adminDashboard(from, to);
    }

    /** Tableau de bord simplifié : ventes et activité personnelles du vendeur connecté. */
    @GetMapping("/dashboard/seller")
    public SellerDashboard sellerDashboard() {
        return reportService.sellerDashboard();
    }

    @GetMapping("/dashboard/cashier")
    @PreAuthorize("hasAnyRole('ADMIN', 'CAISSIER')")
    public CashierDashboard cashierDashboard() {
        return reportService.cashierDashboard();
    }

    @GetMapping("/sales")
    @PreAuthorize("hasRole('ADMIN')")
    public SalesReport salesReport(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return reportService.salesReport(from, to);
    }
}
