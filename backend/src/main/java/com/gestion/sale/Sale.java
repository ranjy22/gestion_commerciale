package com.gestion.sale;

import com.gestion.customer.Customer;
import com.gestion.user.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "sales")
@Getter
@Setter
public class Sale {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 30)
    private String reference;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id")
    private Customer customer;

    /** Vendeur responsable de la transaction (RG07). */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "seller_id")
    private User seller;

    @Column(name = "sale_date", nullable = false)
    private LocalDateTime saleDate = LocalDateTime.now();

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private SaleStatus status = SaleStatus.BROUILLON;

    /** Caissier ayant pris en charge / encaissé la commande (traçabilité). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "cashier_id")
    private User cashier;

    @Column(name = "submitted_at")
    private LocalDateTime submittedAt;

    @Column(name = "taken_at")
    private LocalDateTime takenAt;

    @Column(name = "paid_at")
    private LocalDateTime paidAt;

    /** Vrai tant que les quantités de la commande sont réservées dans products.reserved_quantity. */
    @Column(name = "stock_reserved", nullable = false)
    private boolean stockReserved = false;

    @Column(name = "reservation_expires_at")
    private LocalDateTime reservationExpiresAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_status", nullable = false, length = 20)
    private SalePaymentStatus paymentStatus = SalePaymentStatus.NON_PAYEE;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal subtotal = BigDecimal.ZERO;

    /** Remise globale (en plus des remises par ligne). */
    @Column(name = "discount_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal discountAmount = BigDecimal.ZERO;

    @Column(name = "total_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal totalAmount = BigDecimal.ZERO;

    @Column(name = "amount_paid", nullable = false, precision = 15, scale = 2)
    private BigDecimal amountPaid = BigDecimal.ZERO;

    /** Somme remise par le client en espèces (pour calculer la monnaie rendue sur le ticket). */
    @Column(name = "amount_tendered", precision = 15, scale = 2)
    private BigDecimal amountTendered;

    @Column(name = "change_due", precision = 15, scale = 2)
    private BigDecimal changeDue;

    @Column(columnDefinition = "text")
    private String notes;

    @Column(name = "cancel_requested", nullable = false)
    private boolean cancelRequested = false;

    @Column(name = "cancel_request_reason")
    private String cancelRequestReason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "cancel_requested_by")
    private User cancelRequestedBy;

    @Column(name = "cancel_requested_at")
    private LocalDateTime cancelRequestedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "cancelled_by")
    private User cancelledBy;

    @Column(name = "cancelled_at")
    private LocalDateTime cancelledAt;

    @Column(name = "cancel_reason")
    private String cancelReason;

    @OneToMany(mappedBy = "sale", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id")
    private List<SaleItem> items = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    void onCreate() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    public void addItem(SaleItem item) {
        item.setSale(this);
        items.add(item);
    }

    /** Solde restant dû (RG09). */
    public BigDecimal getBalance() {
        return totalAmount.subtract(amountPaid);
    }

    public void refreshPaymentStatus() {
        if (amountPaid.signum() <= 0) {
            paymentStatus = totalAmount.signum() == 0 ? SalePaymentStatus.PAYEE : SalePaymentStatus.NON_PAYEE;
        } else if (amountPaid.compareTo(totalAmount) >= 0) {
            paymentStatus = SalePaymentStatus.PAYEE;
        } else {
            paymentStatus = SalePaymentStatus.PARTIELLE;
        }
    }
}
