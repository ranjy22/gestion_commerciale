package com.gestion.user;

import java.util.Set;

/** Codes des permissions configurables du vendeur (voir migration V2). */
public final class PermissionCodes {

    public static final String VENTE_REMISE = "VENTE_REMISE";
    public static final String VENTE_CREDIT = "VENTE_CREDIT";
    public static final String VENTE_MODIFIER_PRIX = "VENTE_MODIFIER_PRIX";
    public static final String VENTE_ANNULER = "VENTE_ANNULER";
    public static final String CAISSE_ENCAISSER = "CAISSE_ENCAISSER";
    public static final String FACTURE_IMPRIMER = "FACTURE_IMPRIMER";
    public static final String CLIENT_CREER = "CLIENT_CREER";
    public static final String CLIENT_MODIFIER = "CLIENT_MODIFIER";

    /** Permissions accordées par défaut à un nouveau vendeur. */
    public static final Set<String> VENDEUR_DEFAULTS = Set.of(CAISSE_ENCAISSER, FACTURE_IMPRIMER, CLIENT_CREER);

    private PermissionCodes() {
    }
}
