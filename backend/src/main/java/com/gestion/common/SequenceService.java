package com.gestion.common;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Year;

/**
 * Génère des numéros de documents consécutifs par préfixe et par année (ex. FAC-2026-000001).
 * L'UPSERT PostgreSQL verrouille la ligne : deux transactions concurrentes ne peuvent pas
 * obtenir le même numéro.
 */
@Service
@RequiredArgsConstructor
public class SequenceService {

    public static final String SALE = "VTE";
    public static final String ORDER = "CMD";
    public static final String INVOICE = "FAC";
    public static final String CREDIT_NOTE = "AV";
    public static final String PURCHASE = "ACH";
    public static final String PAYMENT_IN = "REC";
    public static final String PAYMENT_OUT = "DEC";

    private final JdbcTemplate jdbcTemplate;

    @Transactional(propagation = Propagation.MANDATORY)
    public String next(String prefix) {
        int year = Year.now().getValue();
        Long value = jdbcTemplate.queryForObject("""
                INSERT INTO document_sequences (prefix, year, last_value) VALUES (?, ?, 1)
                ON CONFLICT (prefix, year) DO UPDATE SET last_value = document_sequences.last_value + 1
                RETURNING last_value
                """, Long.class, prefix, year);
        return String.format("%s-%d-%06d", prefix, year, value);
    }
}
