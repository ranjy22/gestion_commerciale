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

    public record TopProduct(Long productId, String name, String sku, BigDecimal quantity, BigDecimal revenue) {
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
                                 long pendingCancelRequests, List<TopProduct> topProducts,
                                 List<DailyPoint> salesEvolution, List<LabelAmount> salesBySeller,
                                 List<StockAlert> stockAlerts, List<RecentSale> recentSales) {
    }

    public record SellerDashboard(BigDecimal todayRevenue, long todayCount, BigDecimal monthRevenue, long monthCount,
                                  BigDecimal openCredits, long draftOrders, long pendingOrders,
                                  List<DailyPoint> salesEvolution, List<RecentSale> recentSales) {
    }

    public record CashierDashboard(long queueWaiting, long queueInProgress, long myInProgress, long todayCount,
                                   BigDecimal todayRevenue, List<LabelAmount> todayByMethod,
                                   List<RecentSale> recentSales) {
    }

    public record SalesReport(LocalDate from, LocalDate to, BigDecimal revenue, BigDecimal cost, BigDecimal margin,
                              BigDecimal discounts, long salesCount, long cancelledCount,
                              List<DailyPoint> evolution, List<TopProduct> topProducts,
                              List<LabelAmount> byCategory, List<LabelAmount> bySeller,
                              List<LabelAmount> byPaymentMethod) {
    }
}
