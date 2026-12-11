package com.gestion.settings;

import com.gestion.audit.AuditService;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class SettingsService {

    private final CompanySettingsRepository repository;
    private final AuditService auditService;

    public record CompanySettingsDto(
            @NotBlank(message = "Le nom de l'entreprise est obligatoire") @Size(max = 150) String name,
            @Size(max = 255) String address,
            @Size(max = 50) String phone,
            @Size(max = 150) String email,
            @Size(max = 50) String nif,
            @Size(max = 50) String stat,
            @Size(max = 50) String rcs,
            @NotBlank @Size(max = 10) String currencyCode,
            @NotBlank @Size(max = 10) String currencySymbol,
            @NotNull @Min(58) @Max(80) Integer ticketWidthMm,
            @Size(max = 255) String ticketHeader,
            @Size(max = 255) String ticketFooter,
            @Min(value = 5, message = "Réservation : 5 minutes minimum")
            @Max(value = 1440, message = "Réservation : 24 heures maximum") Integer reservationMinutes) {

        public static CompanySettingsDto from(CompanySettings s) {
            return new CompanySettingsDto(s.getName(), s.getAddress(), s.getPhone(), s.getEmail(), s.getNif(),
                    s.getStat(), s.getRcs(), s.getCurrencyCode(), s.getCurrencySymbol(), s.getTicketWidthMm(),
                    s.getTicketHeader(), s.getTicketFooter(), s.getReservationMinutes());
        }
    }

    @Transactional(readOnly = true)
    public CompanySettings getEntity() {
        return repository.findById(CompanySettings.SINGLE_ID).orElseGet(() -> {
            CompanySettings s = new CompanySettings();
            s.setName("Mon Entreprise");
            return s;
        });
    }

    @Transactional(readOnly = true)
    public CompanySettingsDto get() {
        return CompanySettingsDto.from(getEntity());
    }

    @Transactional
    public CompanySettingsDto update(CompanySettingsDto dto) {
        int width = dto.ticketWidthMm() < 70 ? 58 : 80;
        CompanySettings s = repository.findById(CompanySettings.SINGLE_ID).orElseGet(CompanySettings::new);
        s.setName(dto.name().trim());
        s.setAddress(dto.address());
        s.setPhone(dto.phone());
        s.setEmail(dto.email());
        s.setNif(dto.nif());
        s.setStat(dto.stat());
        s.setRcs(dto.rcs());
        s.setCurrencyCode(dto.currencyCode().trim().toUpperCase());
        s.setCurrencySymbol(dto.currencySymbol().trim());
        s.setTicketWidthMm(width);
        s.setTicketHeader(dto.ticketHeader());
        s.setTicketFooter(dto.ticketFooter());
        if (dto.reservationMinutes() != null) {
            s.setReservationMinutes(dto.reservationMinutes());
        }
        repository.save(s);
        auditService.log("MODIFICATION_PARAMETRES", "COMPANY_SETTINGS", s.getId(), null);
        return CompanySettingsDto.from(s);
    }
}
