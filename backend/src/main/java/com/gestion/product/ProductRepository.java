package com.gestion.product;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ProductRepository extends JpaRepository<Product, Long>, JpaSpecificationExecutor<Product> {

    Optional<Product> findBySkuIgnoreCase(String sku);

    Optional<Product> findByBarcode(String barcode);

    boolean existsBySkuIgnoreCaseAndIdNot(String sku, Long id);

    boolean existsByBarcodeAndIdNot(String barcode, Long id);

    /**
     * Verrouille les lignes produits (SELECT ... FOR UPDATE) jusqu'à la fin de la transaction.
     * Le tri par id garantit un ordre de verrouillage identique pour toutes les transactions
     * et évite les interblocages entre deux ventes simultanées.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Product p WHERE p.id IN :ids ORDER BY p.id")
    List<Product> findAllByIdForUpdate(@Param("ids") Collection<Long> ids);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Product p WHERE p.id = :id")
    Optional<Product> findByIdForUpdate(@Param("id") Long id);

    @EntityGraph(attributePaths = "category")
    @Query("SELECT p FROM Product p WHERE p.active = true AND p.quantity <= p.minStock ORDER BY p.quantity ASC, p.name")
    List<Product> findLowStock();

    long countByActiveTrue();

    @Query("SELECT COUNT(p) FROM Product p WHERE p.active = true AND p.quantity <= 0")
    long countOutOfStock();

    @Query("SELECT COUNT(p) FROM Product p WHERE p.active = true AND p.quantity <= p.minStock")
    long countLowStock();

    @EntityGraph(attributePaths = "category")
    @Query("SELECT p FROM Product p ORDER BY p.name")
    List<Product> findAllWithCategory();
}
