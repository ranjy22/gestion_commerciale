package com.gestion.category;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class CategoryDtos {

    private CategoryDtos() {
    }

    public record CategoryRequest(@NotBlank(message = "Le nom est obligatoire") @Size(max = 100) String name,
                                  @Size(max = 255) String description) {
    }

    public record CategoryResponse(Long id, String name, String description, boolean active, long productCount) {
        public static CategoryResponse from(Category c, long count) {
            return new CategoryResponse(c.getId(), c.getName(), c.getDescription(), c.isActive(), count);
        }
    }
}
