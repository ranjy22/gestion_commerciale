package com.gestion.reporting;

import com.gestion.common.util.DateRange;
import com.gestion.product.ProductPackaging;
import com.gestion.reporting.ReportDtos.*;
import com.gestion.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Statistiques calculées directement en SQL (agrégations PostgreSQL). */
@Service
@RequiredArgsConstructor
public class ReportService {

    private static final String ENGAGED = "('COMMANDE', 'PARTIELLEMENT_RECEPTIONNE', 'RECEPTIONNE')";

    private static final RowMapper<RecentSale> RECENT_SALE = (rs, i) -> new RecentSale(rs.getLong("id"),
            rs.getString("reference"), rs.getTimestamp("sale_date").toLocalDateTime(), rs.getString("customer_name"),
            rs.getString("seller_name"), rs.getBigDecimal("total_amount"), rs.getBigDecimal("balance"),
            rs.getString("status"), rs.getString("payment_status"));

    private static final String RECENT_SALES_SQL = """
            SELECT s.id, s.reference, s.sale_date, c.name AS customer_name, u.full_name AS seller_name,
                   s.total_amount, s.total_amount - s.amount_paid AS balance, s.status, s.payment_status
            FROM sales s JOIN users u ON u.id = s.seller_id LEFT JOIN customers c ON c.id = s.customer_id
            """;

    private final JdbcTemplate jdbc;

    @Transactional(readOnly = true)
    public AdminDashboard adminDashboard(LocalDate from, LocalDate to) {
        DateRange r = DateRange.of(from, to);
        BigDecimal revenue = sum("SELECT COALESCE(SUM(total_amount), 0) FROM sales WHERE status = 'PAYEE' "
                + "AND sale_date >= ? AND sale_date < ?", r.start(), r.end());
        long count = count("SELECT COUNT(*) FROM sales WHERE status = 'PAYEE' AND sale_date >= ? AND sale_date < ?",
                r.start(), r.end());
        BigDecimal cost = costOfSales(r);
        BigDecimal purchases = sum("SELECT COALESCE(SUM(total_amount), 0) FROM purchases WHERE status IN " + ENGAGED
                + " AND order_date >= ? AND order_date <= ?", r.from(), r.to());
        BigDecimal cashIn = sum("SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'VALIDE' "
                + "AND direction = 'ENCAISSEMENT' AND payment_date >= ? AND payment_date < ?", r.start(), r.end());
        BigDecimal cashOut = sum("SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'VALIDE' "
                + "AND direction = 'DECAISSEMENT' AND payment_date >= ? AND payment_date < ?", r.start(), r.end());

        long products = count("SELECT COUNT(*) FROM products WHERE active");
        long outOfStock = count("SELECT COUNT(*) FROM products WHERE active AND quantity <= 0");
        long lowStock = count("SELECT COUNT(*) FROM products WHERE active AND quantity <= min_stock");
        BigDecimal customerDebts = sum("SELECT COALESCE(SUM(total_amount - amount_paid), 0) FROM sales "
                + "WHERE status = 'PAYEE'");
        BigDecimal supplierDebts = sum("SELECT COALESCE(SUM(total_amount - amount_paid), 0) FROM purchases "
                + "WHERE status IN " + ENGAGED);
        long pendingCancel = count("SELECT COUNT(*) FROM sales WHERE cancel_requested AND status = 'PAYEE'");
        long pendingOrders = count("SELECT COUNT(*) FROM sales WHERE status IN ('EN_ATTENTE', 'EN_COURS_PAIEMENT')");

        List<StockAlert> alerts = jdbc.query("""
                SELECT id, name, sku, quantity, min_stock, unit FROM products
                WHERE active AND quantity <= min_stock ORDER BY quantity, name LIMIT 8
                """, (rs, i) -> new StockAlert(rs.getLong("id"), rs.getString("name"), rs.getString("sku"),
                rs.getBigDecimal("quantity"), rs.getBigDecimal("min_stock"), rs.getString("unit")));
        List<RecentSale> recent = jdbc.query(RECENT_SALES_SQL + " ORDER BY s.id DESC LIMIT 8", RECENT_SALE);

        BigDecimal avg = count == 0 ? BigDecimal.ZERO : revenue.divide(BigDecimal.valueOf(count), 2, RoundingMode.HALF_UP);
        return new AdminDashboard(r.from(), r.to(), revenue, count, avg, purchases, revenue.subtract(cost), cashIn,
                cashOut, products, outOfStock, lowStock, customerDebts, supplierDebts, pendingCancel, pendingOrders,
                topProducts(r, 5), evolution(r, null), bySeller(r), alerts, recent);
    }

    @Transactional(readOnly = true)
    /**
     * Tableau de bord du vendeur : uniquement ses commandes, aucun indicateur financier global.
     * Commandes du jour, en attente de paiement, payées et annulées aujourd'hui, dernières commandes.
     */
    public SellerDashboard sellerDashboard() {
        Long sellerId = SecurityUtils.currentUser().getId();
        DateRange day = DateRange.of(LocalDate.now(), LocalDate.now());
        long todayOrders = count("SELECT COUNT(*) FROM sales WHERE seller_id = ? AND status <> 'BROUILLON' "
                + "AND created_at >= ? AND created_at < ?", sellerId, day.start(), day.end());
        long pending = count("SELECT COUNT(*) FROM sales WHERE seller_id = ? "
                + "AND status IN ('EN_ATTENTE', 'EN_COURS_PAIEMENT')", sellerId);
        long paidToday = count("SELECT COUNT(*) FROM sales WHERE seller_id = ? AND status = 'PAYEE' "
                + "AND paid_at >= ? AND paid_at < ?", sellerId, day.start(), day.end());
        BigDecimal paidAmount = sum("SELECT COALESCE(SUM(total_amount), 0) FROM sales WHERE seller_id = ? "
                + "AND status = 'PAYEE' AND paid_at >= ? AND paid_at < ?", sellerId, day.start(), day.end());
        long cancelledToday = count("SELECT COUNT(*) FROM sales WHERE seller_id = ? "
                + "AND status IN ('ANNULEE', 'REMBOURSEE') AND cancelled_at >= ? AND cancelled_at < ?",
                sellerId, day.start(), day.end());
        long drafts = count("SELECT COUNT(*) FROM sales WHERE seller_id = ? AND status = 'BROUILLON'", sellerId);
        List<RecentSale> recent = jdbc.query(RECENT_SALES_SQL + " WHERE s.seller_id = ? AND s.status <> 'BROUILLON'"
                + " ORDER BY s.id DESC LIMIT 10", RECENT_SALE, sellerId);
        return new SellerDashboard(todayOrders, pending, paidToday, paidAmount, cancelledToday, drafts, recent);
    }

    @Transactional(readOnly = true)
    public SalesReport salesReport(LocalDate from, LocalDate to) {
        DateRange r = DateRange.of(from, to);
        BigDecimal revenue = sum("SELECT COALESCE(SUM(total_amount), 0) FROM sales WHERE status = 'PAYEE' "
                + "AND sale_date >= ? AND sale_date < ?", r.start(), r.end());
        BigDecimal discounts = sum("""
                SELECT COALESCE(SUM(s.discount_amount), 0)
                     + COALESCE((SELECT SUM(si.discount_amount) FROM sale_items si JOIN sales x ON x.id = si.sale_id
                                 WHERE x.status = 'PAYEE' AND x.sale_date >= ? AND x.sale_date < ?), 0)
                FROM sales s WHERE s.status = 'PAYEE' AND s.sale_date >= ? AND s.sale_date < ?
                """, r.start(), r.end(), r.start(), r.end());
        long count = count("SELECT COUNT(*) FROM sales WHERE status = 'PAYEE' AND sale_date >= ? AND sale_date < ?",
                r.start(), r.end());
        long cancelled = count("SELECT COUNT(*) FROM sales WHERE status = 'ANNULEE' AND sale_date >= ? AND sale_date < ?",
                r.start(), r.end());
        BigDecimal cost = costOfSales(r);

        List<LabelAmount> byCategory = jdbc.query("""
                SELECT COALESCE(c.name, 'Sans catégorie') AS label, COUNT(DISTINCT s.id) AS cnt, SUM(si.line_total) AS amount
                FROM sale_items si JOIN sales s ON s.id = si.sale_id
                JOIN products p ON p.id = si.product_id LEFT JOIN categories c ON c.id = p.category_id
                WHERE s.status = 'PAYEE' AND s.sale_date >= ? AND s.sale_date < ?
                GROUP BY COALESCE(c.name, 'Sans catégorie') ORDER BY amount DESC
                """, LABEL_AMOUNT, r.start(), r.end());
        List<LabelAmount> byMethod = jdbc.query("""
                SELECT m.name AS label, COUNT(*) AS cnt,
                       SUM(CASE WHEN p.direction = 'ENCAISSEMENT' THEN p.amount ELSE -p.amount END) AS amount
                FROM payments p JOIN payment_methods m ON m.id = p.payment_method_id
                WHERE p.status = 'VALIDE' AND p.sale_id IS NOT NULL AND p.payment_date >= ? AND p.payment_date < ?
                GROUP BY m.name ORDER BY amount DESC
                """, LABEL_AMOUNT, r.start(), r.end());
        return new SalesReport(r.from(), r.to(), revenue, cost, revenue.subtract(cost), discounts, count, cancelled,
                evolution(r, null), topProducts(r, 20), byCategory, bySeller(r), byMethod, bySaleMode(r));
    }

    // ------------------------------------------------------------------ requêtes communes

    private static final RowMapper<LabelAmount> LABEL_AMOUNT = (rs, i) ->
            new LabelAmount(rs.getString("label"), rs.getLong("cnt"), rs.getBigDecimal("amount"));

    private BigDecimal costOfSales(DateRange r) {
        return sum("""
                SELECT COALESCE(SUM(si.quantity * si.unit_cost), 0) FROM sale_items si JOIN sales s ON s.id = si.sale_id
                WHERE s.status = 'PAYEE' AND s.sale_date >= ? AND s.sale_date < ?
                """, r.start(), r.end()).setScale(2, RoundingMode.HALF_UP);
    }

    /**
     * Produits les plus vendus, avec la ventilation détail / gros : une ligne vendue par conditionnement
     * (packaging_quantity renseigné) compte « en gros », une ligne à l'unité compte « au détail ».
     */
    private List<TopProduct> topProducts(DateRange r, int limit) {
        List<TopProduct> top = jdbc.query("""
                SELECT si.product_id, MAX(si.product_name) AS name, MAX(si.product_sku) AS sku, MAX(p.unit) AS unit,
                       SUM(si.quantity) AS qty, SUM(si.line_total) AS revenue,
                       SUM(CASE WHEN si.packaging_quantity IS NULL THEN si.quantity ELSE 0 END) AS retail_qty,
                       SUM(CASE WHEN si.packaging_quantity IS NULL THEN si.line_total ELSE 0 END) AS retail_revenue,
                       SUM(CASE WHEN si.packaging_quantity IS NULL THEN 0 ELSE si.quantity END) AS wholesale_qty,
                       SUM(CASE WHEN si.packaging_quantity IS NULL THEN 0 ELSE si.line_total END) AS wholesale_revenue
                FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
                WHERE s.status = 'PAYEE' AND s.sale_date >= ? AND s.sale_date < ?
                GROUP BY si.product_id ORDER BY qty DESC, revenue DESC LIMIT ?
                """, (rs, i) -> new TopProduct(rs.getLong("product_id"), rs.getString("name"), rs.getString("sku"),
                rs.getString("unit"), rs.getBigDecimal("qty"), rs.getBigDecimal("revenue"),
                rs.getBigDecimal("retail_qty"), rs.getBigDecimal("retail_revenue"),
                rs.getBigDecimal("wholesale_qty"), rs.getBigDecimal("wholesale_revenue"), new ArrayList<>()),
                r.start(), r.end(), limit);
        if (top.isEmpty()) {
            return top;
        }
        Map<Long, TopProduct> byId = new HashMap<>();
        top.forEach(t -> byId.put(t.productId(), t));
        jdbc.query("""
                SELECT si.product_id, si.packaging_name AS name, si.packaging_factor AS factor,
                       SUM(si.packaging_quantity) AS qty, SUM(si.quantity) AS base_qty, SUM(si.line_total) AS revenue
                FROM sale_items si JOIN sales s ON s.id = si.sale_id
                WHERE s.status = 'PAYEE' AND s.sale_date >= ? AND s.sale_date < ? AND si.packaging_quantity IS NOT NULL
                GROUP BY si.product_id, si.packaging_name, si.packaging_factor
                ORDER BY si.packaging_factor DESC
                """, rs -> {
            TopProduct t = byId.get(rs.getLong("product_id"));
            if (t != null) {
                String name = rs.getString("name");
                BigDecimal factor = rs.getBigDecimal("factor");
                t.packagings().add(new PackagingSold(name, factor, ProductPackaging.label(name, factor),
                        rs.getBigDecimal("qty"), rs.getBigDecimal("base_qty"), rs.getBigDecimal("revenue")));
            }
        }, r.start(), r.end());
        return top;
    }

    /** Chiffre d'affaires des lignes vendues à l'unité et par conditionnement (avant remise globale). */
    private List<LabelAmount> bySaleMode(DateRange r) {
        return jdbc.query("""
                SELECT CASE WHEN si.packaging_quantity IS NULL THEN 'Au détail' ELSE 'En gros' END AS label,
                       COUNT(DISTINCT s.id) AS cnt, SUM(si.line_total) AS amount
                FROM sale_items si JOIN sales s ON s.id = si.sale_id
                WHERE s.status = 'PAYEE' AND s.sale_date >= ? AND s.sale_date < ?
                GROUP BY 1 ORDER BY 1
                """, LABEL_AMOUNT, r.start(), r.end());
    }

    /** Évolution quotidienne, jours sans vente inclus (generate_series). */
    private List<DailyPoint> evolution(DateRange r, Long sellerId) {
        String sellerFilter = sellerId == null ? "" : " AND s.seller_id = " + sellerId;
        return jdbc.query("""
                SELECT d::date AS day, COALESCE(SUM(s.total_amount), 0) AS revenue, COUNT(s.id) AS cnt
                FROM generate_series(?::date, ?::date, interval '1 day') d
                LEFT JOIN sales s ON s.status = 'PAYEE' AND s.sale_date >= d AND s.sale_date < d + interval '1 day'
                """ + sellerFilter + """
                 GROUP BY d ORDER BY d
                """, (rs, i) -> new DailyPoint(rs.getDate("day").toLocalDate(), rs.getBigDecimal("revenue"),
                rs.getLong("cnt")), r.from(), r.to());
    }

    private List<LabelAmount> bySeller(DateRange r) {
        return jdbc.query("""
                SELECT u.full_name AS label, COUNT(s.id) AS cnt, SUM(s.total_amount) AS amount
                FROM sales s JOIN users u ON u.id = s.seller_id
                WHERE s.status = 'PAYEE' AND s.sale_date >= ? AND s.sale_date < ?
                GROUP BY u.full_name ORDER BY amount DESC
                """, LABEL_AMOUNT, r.start(), r.end());
    }

    private BigDecimal sum(String sql, Object... args) {
        BigDecimal v = jdbc.queryForObject(sql, BigDecimal.class, args);
        return v == null ? BigDecimal.ZERO : v;
    }

    private long count(String sql, Object... args) {
        Long v = jdbc.queryForObject(sql, Long.class, args);
        return v == null ? 0 : v;
    }
}
