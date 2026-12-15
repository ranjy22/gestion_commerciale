package com.gestion.reporting;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class ReportDtos {

    private ReportDtos() {
    }

    public record DailyPoint(LocalDate date, BigDecimal revenue, long count) {
    }

    /**
     * Produit vendu sur la période. {@code quantity} est le total en unité de base (pièces) ;
     * la ventilation distingue la vente au détail (à l'unité) et la vente en gros (par conditionnement).
     */
    public record TopProduct(Long productId, String name, String sku, String unit, BigDecimal quantity,
                             BigDecimal revenue, BigDecimal retailQuantity, BigDecimal retailRevenue,
                             BigDecimal wholesaleQuantity, BigDecimal wholesaleRevenue,
                             List<PackagingSold> packagings) {
    }

    /** Quantité vendue d'un conditionnement donné (ex. 12 « Carton de 24 » = 288 pièces). */
    public record PackagingSold(String name, BigDecimal factor, String label, BigDecimal quantity,
                                BigDecimal baseQuantity, BigDecimal revenue) {
    }

    public record LabelAmount(String label, long count, BigDecimal amount) {
    }

    public record StockAlert(Long productId, String name, String sku, BigDecimal quantity, BigDecimal minStock,
                             String unit) {
    }

    public record RecentSale(Long id, String reference, LocalDateTime saleDate, String customerName,
                             String sellerName, BigDecimal totalAmount, BigDecimal balance, String status,
                             String paymentStatus) {
    }

    public record AdminDashboard(LocalDate from, LocalDate to, BigDecimal revenue, long salesCount,
                                 BigDecimal averageBasket, BigDecimal purchasesTotal, BigDecimal estimatedMargin,
                                 BigDecimal cashIn, BigDecimal cashOut, long productsCount, long outOfStockCount,
                                 long lowStockCount, BigDecimal customerDebts, BigDecimal supplierDebts,
                                 long pendingCancelRequests, long pendingOrders, List<TopProduct> topProducts,
                                 List<DailyPoint> salesEvolution, List<LabelAmount> salesBySeller,
                                 List<StockAlert> stockAlerts, List<RecentSale> recentSales) {
    }

    public record SellerDashboard(long todayOrders, long pendingOrders, long paidToday, BigDecimal paidTodayAmount,
                                  long cancelledToday, long draftOrders, List<RecentSale> recentSales) {
    }

    public record SalesReport(LocalDate from, LocalDate to, BigDecimal revenue, BigDecimal cost, BigDecimal margin,
                              BigDecimal discounts, long salesCount, long cancelledCount,
                              List<DailyPoint> evolution, List<TopProduct> topProducts,
                              List<LabelAmount> byCategory, List<LabelAmount> bySeller,
                              List<LabelAmount> byPaymentMethod, List<LabelAmount> bySaleMode) {
    }
}
