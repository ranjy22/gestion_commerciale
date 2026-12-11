package com.gestion.invoice;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.List;
import java.util.Optional;

public interface InvoiceRepository extends JpaRepository<Invoice, Long>, JpaSpecificationExecutor<Invoice> {

    @Override
    @EntityGraph(attributePaths = {"sale", "sale.customer", "sale.seller", "createdBy"})
    Page<Invoice> findAll(Specification<Invoice> spec, Pageable pageable);

    List<Invoice> findBySaleIdOrderByIdAsc(Long saleId);

    Optional<Invoice> findFirstBySaleIdAndTypeOrderByIdAsc(Long saleId, Invoice.InvoiceType type);
}
