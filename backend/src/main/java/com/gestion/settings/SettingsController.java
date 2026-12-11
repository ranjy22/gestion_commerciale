package com.gestion.settings;

import com.gestion.settings.SettingsService.CompanySettingsDto;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/settings")
@RequiredArgsConstructor
@Tag(name = "Paramètres")
public class SettingsController {

    private final SettingsService settingsService;

    /** Lecture ouverte à tout utilisateur connecté (nécessaire à l'impression des tickets). */
    @GetMapping("/company")
    public CompanySettingsDto get() {
        return settingsService.get();
    }

    @PutMapping("/company")
    @PreAuthorize("hasRole('ADMIN')")
    public CompanySettingsDto update(@Valid @RequestBody CompanySettingsDto dto) {
        return settingsService.update(dto);
    }
}
