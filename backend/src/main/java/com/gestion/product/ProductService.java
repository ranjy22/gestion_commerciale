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
import com.gestion.product.ProductDtos.PackagingRequest;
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
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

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
    private final ProductPackagingRepository packagingRepository;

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
                // code-barres d'un conditionnement (carton scanné) : le produit est trouvé aussi
                var packagingBarcode = q.subquery(Long.class);
                var pk = packagingBarcode.from(ProductPackaging.class);
                packagingBarcode.select(pk.get("id"))
                        .where(cb.equal(pk.get("product"), root), cb.equal(pk.get("barcode"), search.trim()));
                p.add(cb.or(cb.like(cb.lower(root.get("name")), like),
                        cb.like(cb.lower(root.get("sku")), like),
                        cb.equal(root.get("barcode"), search.trim()),
                        cb.exists(packagingBarcode)));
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
        boolean admin = SecurityUtils.currentUser().isAdmin();
        // Carton scanné : on renvoie le produit en indiquant le conditionnement à ajouter
        var packaging = packagingRepository.findByBarcode(code.trim()).filter(pk -> admin || pk.isActive());
        if (packaging.isPresent()) {
            return ProductResponse.from(packaging.get().getProduct(), admin, packaging.get().getId());
        }
        Product p = repository.findByBarcode(code.trim())
                .or(() -> repository.findBySkuIgnoreCase(code.trim()))
                .orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND, "Aucun produit pour le code " + code));
        return ProductResponse.from(p, admin);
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
        String oldPackagings = describePackagings(p);
        apply(p, req);
        String details = p.getSku();
        if (oldPrice.compareTo(p.getSalePrice()) != 0) {
            details += " - prix de vente " + oldPrice.toPlainString() + " -> " + p.getSalePrice().toPlainString();
        }
        String newPackagings = describePackagings(p);
        if (!oldPackagings.equals(newPackagings)) {
            details += " - conditionnements [" + oldPackagings + "] -> [" + newPackagings + "]";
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
                            + " : import annulé, aucune donnée n'a été modifiée");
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
        if (req.packagings() != null) {
            applyPackagings(p, req.packagings());
        }
    }

    /**
     * Remplace la liste des conditionnements : ceux qui portent un id sont modifiés, les autres créés,
     * ceux qui ne figurent plus dans la liste sont supprimés (les ventes et achats passés gardent
     * leur copie du nom et du coefficient).
     */
    private void applyPackagings(Product p, List<PackagingRequest> requests) {
        Map<Long, ProductPackaging> existing = p.getPackagings().stream()
                .filter(pk -> pk.getId() != null)
                .collect(Collectors.toMap(ProductPackaging::getId, Function.identity()));
        Set<String> names = new HashSet<>();
        Set<String> barcodes = new HashSet<>();
        String productBarcode = p.getBarcode();
        List<ProductPackaging> kept = new ArrayList<>();
        for (PackagingRequest r : requests) {
            String name = r.name().trim();
            if (!names.add(name.toLowerCase())) {
                throw new BusinessException("Le conditionnement « " + name + " » est défini deux fois");
            }
            if (name.equalsIgnoreCase(p.getUnit())) {
                throw new BusinessException("« " + name + " » est déjà l'unité de base du produit");
            }
            String barcode = r.barcode() == null || r.barcode().isBlank() ? null : r.barcode().trim();
            if (barcode != null) {
                if (!barcodes.add(barcode) || barcode.equals(productBarcode)
                        || repository.findByBarcode(barcode).isPresent()
                        || (p.getId() != null && packagingRepository.existsByBarcodeAndProductIdNot(barcode, p.getId()))
                        || (p.getId() == null && packagingRepository.findByBarcode(barcode).isPresent())) {
                    throw new BusinessException(HttpStatus.CONFLICT,
                            "Le code-barres " + barcode + " (" + name + ") est déjà utilisé");
                }
            }
            ProductPackaging pk;
            if (r.id() != null) {
                pk = existing.get(r.id());
                if (pk == null) {
                    throw new BusinessException("Le conditionnement " + r.id() + " n'appartient pas à ce produit");
                }
            } else {
                pk = new ProductPackaging();
                pk.setProduct(p);
            }
            pk.setName(name);
            pk.setFactor(r.factor().setScale(3, java.math.RoundingMode.HALF_UP));
            pk.setBarcode(barcode);
            pk.setSalePrice(Money.of(r.salePrice()));
            pk.setActive(r.active() == null || r.active());
            kept.add(pk);
        }
        // orphanRemoval : les conditionnements absents de la liste sont supprimés
        p.getPackagings().removeIf(pk -> !kept.contains(pk));
        kept.stream().filter(pk -> !p.getPackagings().contains(pk)).forEach(p.getPackagings()::add);
    }

    private static String describePackagings(Product p) {
        return p.getPackagings().stream()
                .map(pk -> pk.getLabel() + " " + pk.getSalePrice().toPlainString() + (pk.isActive() ? "" : " (inactif)"))
                .collect(Collectors.joining(", "));
    }

    private void checkUnique(ProductRequest req, Long id) {
        Long excluded = id == null ? -1L : id;
        if (repository.existsBySkuIgnoreCaseAndIdNot(req.sku().trim(), excluded)) {
            throw new BusinessException(HttpStatus.CONFLICT, "Cette référence (SKU) existe déjà");
        }
        if (req.barcode() != null && !req.barcode().isBlank()) {
            String barcode = req.barcode().trim();
            if (repository.existsByBarcodeAndIdNot(barcode, excluded)) {
                throw new BusinessException(HttpStatus.CONFLICT, "Ce code-barres est déjà utilisé");
            }
            if (packagingRepository.existsByBarcodeAndProductIdNot(barcode, excluded)) {
                throw new BusinessException(HttpStatus.CONFLICT, "Ce code-barres est déjà celui d'un conditionnement");
            }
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
