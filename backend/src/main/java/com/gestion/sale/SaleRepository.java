package com.gestion.sale;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SaleRepository extends JpaRepository<Sale, Long>, JpaSpecificationExecutor<Sale> {

    @Override
    @EntityGraph(attributePaths = {"customer", "seller", "cashier"})
    Page<Sale> findAll(Specification<Sale> spec, Pageable pageable);

    /**
     * Verrou sur la commande (SELECT ... FOR UPDATE) : deux caissiers ne peuvent pas prendre
     * en charge ni encaisser la même commande en même temps.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Sale s WHERE s.id = :id")
    Optional<Sale> findByIdForUpdate(@Param("id") Long id);

    /** File d'attente de la caisse : commandes transmises et commandes en cours d'encaissement. */
    @EntityGraph(attributePaths = {"customer", "seller", "cashier"})
    @Query("SELECT s FROM Sale s WHERE s.status IN :statuses ORDER BY s.submittedAt ASC, s.id ASC")
    List<Sale> findQueue(@Param("statuses") Collection<SaleStatus> statuses);

    /** Commandes dont la réservation de stock a expiré. */
    @Query("SELECT s.id FROM Sale s WHERE s.status = :status AND s.stockReserved = true AND s.reservationExpiresAt < :now")
    List<Long> findExpiredReservations(@Param("status") SaleStatus status, @Param("now") LocalDateTime now);
}
