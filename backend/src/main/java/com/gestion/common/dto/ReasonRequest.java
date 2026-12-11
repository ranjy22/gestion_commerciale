package com.gestion.common.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ReasonRequest(@NotBlank(message = "Le motif est obligatoire") @Size(max = 255) String reason) {
}
