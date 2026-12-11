package com.gestion.sale;

/** Cycle de vie d'une commande (une commande PAYEE est une vente terminée). */
public enum SaleStatus {
    /** En préparation par le vendeur. */
    BROUILLON,
    /** Transmise à la caisse, stock réservé. */
    EN_ATTENTE,
    /** Prise en charge par un caissier : aucun autre caissier ne peut l'encaisser. */
    EN_COURS_PAIEMENT,
    /** Paiement confirmé, stock décrémenté, ticket émis. */
    PAYEE,
    /** Annulée avant paiement. */
    ANNULEE,
    /** Payée puis remboursée (stock réintégré, avoir émis). */
    REMBOURSEE;

    public boolean isOpen() {
        return this == BROUILLON || this == EN_ATTENTE || this == EN_COURS_PAIEMENT;
    }
}
