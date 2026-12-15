package com.gestion.product;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ProductPackagingRepository extends JpaRepository<ProductPackaging, Long> {

    Optional<ProductPackaging> findByBarcode(String barcode);

    boolean existsByBarcodeAndProductIdNot(String barcode, Long productId);
}
