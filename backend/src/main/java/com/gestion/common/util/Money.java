package com.gestion.common.util;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Utilitaires de calcul monétaire (2 décimales, arrondi commercial). */
public final class Money {

    private Money() {
    }

    public static BigDecimal of(BigDecimal value) {
        return value == null ? zero() : value.setScale(2, RoundingMode.HALF_UP);
    }

    public static BigDecimal zero() {
        return BigDecimal.ZERO.setScale(2);
    }

    public static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    public static boolean isPositive(BigDecimal value) {
        return value != null && value.signum() > 0;
    }
}
