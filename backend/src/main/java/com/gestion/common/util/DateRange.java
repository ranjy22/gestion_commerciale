package com.gestion.common.util;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** Période [start, end[ construite à partir de dates incluses (par défaut : mois en cours). */
public record DateRange(LocalDate from, LocalDate to, LocalDateTime start, LocalDateTime end) {

    public static DateRange of(LocalDate from, LocalDate to) {
        LocalDate f = from != null ? from : LocalDate.now().withDayOfMonth(1);
        LocalDate t = to != null ? to : LocalDate.now();
        if (t.isBefore(f)) {
            LocalDate tmp = f;
            f = t;
            t = tmp;
        }
        return new DateRange(f, t, f.atStartOfDay(), t.plusDays(1).atStartOfDay());
    }

    public static LocalDateTime startOrNull(LocalDate from) {
        return from == null ? null : from.atStartOfDay();
    }

    public static LocalDateTime endOrNull(LocalDate to) {
        return to == null ? null : to.plusDays(1).atStartOfDay();
    }
}
