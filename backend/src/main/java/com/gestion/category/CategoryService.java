package com.gestion.category;

import com.gestion.audit.AuditService;
import com.gestion.category.CategoryDtos.CategoryRequest;
import com.gestion.category.CategoryDtos.CategoryResponse;
import com.gestion.common.exception.BusinessException;
import com.gestion.common.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class CategoryService {

    private final CategoryRepository repository;
    private final AuditService auditService;

    @Transactional(readOnly = true)
    public List<CategoryResponse> findAll(Boolean active) {
        Map<Long, Long> counts = new HashMap<>();
        repository.countProductsByCategory().forEach(row -> counts.put((Long) row[0], (Long) row[1]));
        return repository.findAll(Sort.by("name")).stream()
                .filter(c -> active == null || c.isActive() == active)
                .map(c -> CategoryResponse.from(c, counts.getOrDefault(c.getId(), 0L)))
                .toList();
    }

    @Transactional
    public CategoryResponse create(CategoryRequest req) {
        if (repository.existsByNameIgnoreCase(req.name().trim())) {
            throw new BusinessException(HttpStatus.CONFLICT, "Une catégorie porte déjà ce nom");
        }
        Category c = new Category();
        c.setName(req.name().trim());
        c.setDescription(req.description());
        repository.save(c);
        auditService.log("CREATION_CATEGORIE", "CATEGORY", c.getId(), c.getName());
        return CategoryResponse.from(c, 0);
    }

    @Transactional
    public CategoryResponse update(Long id, CategoryRequest req) {
        Category c = get(id);
        if (repository.existsByNameIgnoreCaseAndIdNot(req.name().trim(), id)) {
            throw new BusinessException(HttpStatus.CONFLICT, "Une catégorie porte déjà ce nom");
        }
        c.setName(req.name().trim());
        c.setDescription(req.description());
        auditService.log("MODIFICATION_CATEGORIE", "CATEGORY", id, c.getName());
        return CategoryResponse.from(c, 0);
    }

    @Transactional
    public CategoryResponse setActive(Long id, boolean active) {
        Category c = get(id);
        c.setActive(active);
        auditService.log(active ? "ACTIVATION_CATEGORIE" : "DESACTIVATION_CATEGORIE", "CATEGORY", id, c.getName());
        return CategoryResponse.from(c, 0);
    }

    public Category get(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Catégorie", id));
    }
}
