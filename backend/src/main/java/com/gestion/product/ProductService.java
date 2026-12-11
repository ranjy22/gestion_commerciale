package com.gestion.product;

import com.gestion.audit.AuditService;
import com.gestion.category.Category;
import com.gestion.category.CategoryRepository;
import com.gestion.category.CategoryService;
import com.gestion.common.dto.PageResponse;
import com.gestion.common.exception.BusinessException;
import com.gestion.common.exception.ResourceNotFoundException;
import com.gestion.common.util.Money;
import com.gestion.common.util.Pages;
import com.gestion.inventory.StockMovementType;
import com.gestion.inventory.StockService;
import com.gestion.product.ProductDtos.ImportResult;
import com.gestion.product.ProductDtos.ProductRequest;
import com.gestion.product.ProductDtos.ProductResponse;
import com.gestion.security.SecurityUtils;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class ProductService {

    private static final String CSV_HEADER =
            "sku;code_barres;nom;categorie;prix_achat;prix_vente;quantite;stock_min;unite;actif;description";

    private final ProductRepository repository;
    private final CategoryRepository categoryRepository;
    private final CategoryService categoryService;
    private final StockService stockService;
    private final AuditService auditService;

    @Transactional(readOnly = true)
    public PageResponse<ProductResponse> search(String search, Long categoryId, Boolean active, boolean lowStock,
                                                int page, int size) {
        boolean showCost = SecurityUtils.currentUser().isAdmin();
        // Le vendeur ne voit que les produits actifs
        Boolean activeFilter = showCost ? active : Boolean.TRUE;
        Specification<Product> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (Long.class != q.getResultType() && long.class != q.getResultType()) {
                root.fetch("category", JoinType.LEFT);
            }
            if (search != null && !search.isBlank()) {
                String like = "%" + search.trim().toLowerCase() + "%";
                p.add(cb.or(cb.like(cb.lower(root.get("name")), like),
                        cb.like(cb.lower(root.get("sku")), like),
                        cb.equal(root.get("barcode"), search.trim())));
            }
            if (categoryId != null) p.add(cb.equal(root.get("category").get("id"), categoryId));
            if (activeFilter != null) p.add(cb.equal(root.get("active"), activeFilter));
            if (lowStock) p.add(cb.lessThanOrEqualTo(root.get("quantity"), root.get("minStock")));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return PageResponse.of(repository.findAll(spec, Pages.of(page, size, Sort.by("name"))),
                prod -> ProductResponse.from(prod, showCost));
    }

    @Transactional(readOnly = true)
    public ProductResponse findById(Long id) {
        return ProductResponse.from(get(id), SecurityUtils.currentUser().isAdmin());
    }

    @Transactional(readOnly = true)
    public ProductResponse findByBarcode(String code) {
        Product p = repository.findByBarcode(code.trim())
                .or(() -> repository.findBySkuIgnoreCase(code.trim()))
                .orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND, "Aucun produit pour le code " + code));
        return ProductResponse.from(p, SecurityUtils.currentUser().isAdmin());
    }

    @Transactional
    public ProductResponse create(ProductRequest req) {
        checkUnique(req, null);
        Product p = new Product();
        apply(p, req);
        repository.save(p);
        if (Money.isPositive(req.initialQuantity())) {
            stockService.applyMovement(p, StockMovementType.STOCK_INITIAL, req.initialQuantity(),
                    "Stock initial à la création du produit", "PRODUIT", p.getId(), p.getSku());
        }
        auditService.log("CREATION_PRODUIT", "PRODUCT", p.getId(), p.getSku() + " - " + p.getName());
        return ProductResponse.from(p, true);
    }

    /** La quantité n'est jamais modifiée ici : elle passe par un ajustement justifié (RG06). */
    @Transactional
    public ProductResponse update(Long id, ProductRequest req) {
        Product p = get(id);
        checkUnique(req, id);
        BigDecimal oldPrice = p.getSalePrice();
        apply(p, req);
        String details = p.getSku();
        if (oldPrice.compareTo(p.getSalePrice()) != 0) {
            details += " - prix de vente " + oldPrice.toPlainString() + " -> " + p.getSalePrice().toPlainString();
        }
        auditService.log("MODIFICATION_PRODUIT", "PRODUCT", id, details);
        return ProductResponse.from(p, true);
    }

    @Transactional
    public ProductResponse setActive(Long id, boolean active) {
        Product p = get(id);
        p.setActive(active);
        auditService.log(active ? "ACTIVATION_PRODUIT" : "DESACTIVATION_PRODUIT", "PRODUCT", id, p.getSku());
        return ProductResponse.from(p, true);
    }

    // ------------------------------------------------------------------ Import / export CSV

    @Transactional(readOnly = true)
    public String exportCsv() {
        StringBuilder sb = new StringBuilder("﻿").append(CSV_HEADER).append("\r\n");
        for (Product p : repository.findAllWithCategory()) {
            sb.append(String.join(";", csv(p.getSku()), csv(p.getBarcode()), csv(p.getName()),
                    csv(p.getCategory() != null ? p.getCategory().getName() : ""),
                    p.getPurchasePrice().toPlainString(), p.getSalePrice().toPlainString(),
                    p.getQuantity().stripTrailingZeros().toPlainString(),
                    p.getMinStock().stripTrailingZeros().toPlainString(), csv(p.getUnit()),
                    p.isActive() ? "1" : "0", csv(p.getDescription()))).append("\r\n");
        }
        return sb.toString();
    }

    /**
     * Import CSV (séparateur « ; », même format que l'export). Un SKU existant est mis à jour
     * (hors quantité) ; un SKU inconnu crée le produit avec la quantité indiquée comme stock initial.
     */
    @Transactional
    public ImportResult importCsv(InputStream in) throws IOException {
        int created = 0;
        int updated = 0;
        List<String> errors = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            int lineNo = 0;
            while ((line = reader.readLine()) != null) {
                lineNo++;
                if (lineNo == 1) {
                    continue; // en-tête
                }
                if (line.isBlank()) {
                    continue;
                }
                try {
                    List<String> c = parseCsvLine(line);
                    while (c.size() < 11) c.add("");
                    String sku = c.get(0).trim();
                    if (sku.isEmpty() || c.get(2).isBlank()) {
                        throw new BusinessException("SKU et nom obligatoires");
                    }
                    Category category = c.get(3).isBlank() ? null : categoryRepository.findByNameIgnoreCase(c.get(3).trim())
                            .orElseGet(() -> {
                                Category cat = new Category();
                                cat.setName(c.get(3).trim());
                                return categoryRepository.save(cat);
                            });
                    var existing = repository.findBySkuIgnoreCase(sku);
                    Product p = existing.orElseGet(Product::new);
                    p.setSku(sku);
                    p.setBarcode(c.get(1).isBlank() ? null : c.get(1).trim());
                    p.setName(c.get(2).trim());
                    p.setCategory(category);
                    p.setPurchasePrice(Money.of(dec(c.get(4))));
                    p.setSalePrice(Money.of(dec(c.get(5))));
                    p.setMinStock(dec(c.get(7)));
                    p.setUnit(c.get(8).isBlank() ? "pièce" : c.get(8).trim());
                    p.setActive(!"0".equals(c.get(9).trim()));
                    p.setDescription(c.get(10).isBlank() ? null : c.get(10));
                    repository.saveAndFlush(p);
                    if (existing.isEmpty()) {
                        BigDecimal qty = dec(c.get(6));
                        if (qty.signum() > 0) {
                            stockService.applyMovement(p, StockMovementType.STOCK_INITIAL, qty,
                                    "Stock initial (import CSV)", "PRODUIT", p.getId(), p.getSku());
                        }
                        created++;
                    } else {
                        updated++;
                    }
                } catch (RuntimeException e) {
                    throw new BusinessException("Ligne " + lineNo + " : " + e.getMessage()
                            + " — import annulé, aucune donnée n'a été modifiée");
                }
            }
        }
        auditService.log("IMPORT_PRODUITS", "PRODUCT", null, created + " créé(s), " + updated + " mis à jour");
        return new ImportResult(created, updated, errors);
    }

    // ------------------------------------------------------------------ utilitaires

    public Product get(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Produit", id));
    }

    private void apply(Product p, ProductRequest req) {
        p.setSku(req.sku().trim());
        p.setBarcode(req.barcode() == null || req.barcode().isBlank() ? null : req.barcode().trim());
        p.setName(req.name().trim());
        p.setDescription(req.description());
        p.setCategory(req.categoryId() == null ? null : categoryService.get(req.categoryId()));
        p.setPurchasePrice(Money.of(req.purchasePrice()));
        p.setSalePrice(Money.of(req.salePrice()));
        p.setMinStock(req.minStock());
        p.setUnit(req.unit().trim());
    }

    private void checkUnique(ProductRequest req, Long id) {
        Long excluded = id == null ? -1L : id;
        if (repository.existsBySkuIgnoreCaseAndIdNot(req.sku().trim(), excluded)) {
            throw new BusinessException(HttpStatus.CONFLICT, "Cette référence (SKU) existe déjà");
        }
        if (req.barcode() != null && !req.barcode().isBlank()
                && repository.existsByBarcodeAndIdNot(req.barcode().trim(), excluded)) {
            throw new BusinessException(HttpStatus.CONFLICT, "Ce code-barres est déjà utilisé");
        }
    }

    private static BigDecimal dec(String s) {
        if (s == null || s.isBlank()) return BigDecimal.ZERO;
        try {
            return new BigDecimal(s.trim().replace(" ", "").replace(" ", "").replace(',', '.'));
        } catch (NumberFormatException e) {
            throw new BusinessException("nombre invalide « " + s + " »");
        }
    }

    private static String csv(String s) {
        if (s == null) return "";
        if (s.contains(";") || s.contains("\"") || s.contains("\n") || s.contains("\r")) {
            return "\"" + s.replace("\"", "\"\"") + "\"";
        }
        return s;
    }

    static List<String> parseCsvLine(String line) {
        if (!line.isEmpty() && line.charAt(0) == '﻿') line = line.substring(1);
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (quoted) {
                if (ch == '"' && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    cur.append('"');
                    i++;
                } else if (ch == '"') {
                    quoted = false;
                } else {
                    cur.append(ch);
                }
            } else if (ch == '"') {
                quoted = true;
            } else if (ch == ';') {
                out.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(ch);
            }
        }
        out.add(cur.toString());
        return out;
    }
}
