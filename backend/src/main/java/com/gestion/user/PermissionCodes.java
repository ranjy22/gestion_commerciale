package com.gestion.user;

import java.util.Set;

/**
 * Permissions configurables du vendeur, toutes liées à la prise de commande (voir migrations V2 à V4).
 * Tout le reste (caisse, paiements, tickets, remboursements, gestion) est réservé à l'administrateur.
 */
public final class PermissionCodes {

    public static final String VENTE_REMISE = "VENTE_REMISE";
    public static final String VENTE_MODIFIER_PRIX = "VENTE_MODIFIER_PRIX";
    public static final String COMMANDE_MODIFIER = "COMMANDE_MODIFIER";
    public static final String CLIENT_CREER = "CLIENT_CREER";
    public static final String CLIENT_MODIFIER = "CLIENT_MODIFIER";

    /** Permissions accordées par défaut à un nouveau vendeur. */
    public static final Set<String> VENDEUR_DEFAULTS = Set.of(CLIENT_CREER);

    private PermissionCodes() {
    }
}
