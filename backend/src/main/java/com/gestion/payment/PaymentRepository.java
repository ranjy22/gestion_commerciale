package com.gestion.payment;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.List;

public interface PaymentRepository extends JpaRepository<Payment, Long>, JpaSpecificationExecutor<Payment> {

    @Override
    @EntityGraph(attributePaths = {"paymentMethod", "sale", "purchase", "customer", "supplier", "createdBy"})
    Page<Payment> findAll(Specification<Payment> spec, Pageable pageable);

    @EntityGraph(attributePaths = {"paymentMethod", "createdBy"})
    List<Payment> findBySaleIdOrderByIdAsc(Long saleId);

    @EntityGraph(attributePaths = {"paymentMethod", "createdBy"})
    List<Payment> findByPurchaseIdOrderByIdAsc(Long purchaseId);
}
