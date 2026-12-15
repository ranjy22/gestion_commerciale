/** Nombre d'éléments affichés par page dans toutes les listes de l'application. */
export const PAGE_SIZE = 10;

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const qf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });

/** Montant en Ariary : « 35 000 Ar ». */
export const money = (v, symbol = 'Ar') => `${nf.format(Number(v || 0))} ${symbol}`;
export const num = (v) => nf.format(Number(v || 0));
export const qty = (v) => qf.format(Number(v || 0));

export const date = (v) => (v ? new Date(v).toLocaleDateString('fr-FR') : '');
export const dateTime = (v) =>
  v ? new Date(v).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '';

export const today = () => new Date().toLocaleDateString('sv-SE');
export const firstOfMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('sv-SE');
};

export const LABELS = {
  VALIDEE: 'Validée', ANNULEE: 'Annulée', EN_ATTENTE: 'En attente (caisse)', EN_COURS_PAIEMENT: "En cours d'encaissement",
  REMBOURSEE: 'Remboursée',
  NON_PAYEE: 'Non payée', PARTIELLE: 'Partielle', PAYEE: 'Payée',
  BROUILLON: 'Brouillon', EN_ATTENTE_VALIDATION: 'En attente de validation', COMMANDE: 'Commandé',
  PARTIELLEMENT_RECEPTIONNE: 'Partiellement réceptionné', RECEPTIONNE: 'Réceptionné', ANNULE: 'Annulé',
  ENCAISSEMENT: 'Encaissement', DECAISSEMENT: 'Décaissement', VALIDE: 'Valide',
  FACTURE: 'Facture', AVOIR: 'Avoir', EMISE: 'Émise',
  STOCK_INITIAL: 'Stock initial', ENTREE_ACHAT: "Réception d'achat", SORTIE_VENTE: 'Vente',
  ANNULATION_VENTE: 'Annulation de vente', RETOUR_CLIENT: 'Retour client', RETOUR_FOURNISSEUR: 'Retour fournisseur',
  AJUSTEMENT_ENTREE: 'Ajustement (+)', AJUSTEMENT_SORTIE: 'Ajustement (−)', INVENTAIRE: 'Inventaire',
  ADMIN: 'Administrateur', VENDEUR: 'Vendeur',
  ESPECES: 'Espèces', MOBILE_MONEY: 'Mobile money', BANQUE: 'Banque', AUTRE: 'Autre',
};
export const label = (code) => LABELS[code] || code;

/** Tonalité de badge (statut toujours accompagné de son libellé, jamais couleur seule). */
export const tone = (code) => ({
  VALIDEE: 'ok', PAYEE: 'ok', RECEPTIONNE: 'ok', VALIDE: 'ok', EMISE: 'ok', ENCAISSEMENT: 'ok',
  PARTIELLE: 'warn', PARTIELLEMENT_RECEPTIONNE: 'warn', EN_ATTENTE_VALIDATION: 'warn', COMMANDE: 'info',
  NON_PAYEE: 'bad', ANNULEE: 'bad', EN_ATTENTE: 'warn', EN_COURS_PAIEMENT: 'info', REMBOURSEE: 'neutral', ANNULE: 'bad', DECAISSEMENT: 'neutral', BROUILLON: 'neutral', AVOIR: 'warn',
}[code] || 'neutral');

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
