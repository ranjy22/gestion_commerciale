import { stockBreakdown } from '../utils/format';

/**
 * Sous-ligne « = 2 Carton de 24 + 2 pièce » sous une quantité en unité de base.
 * N'affiche rien si le produit n'a pas de conditionnement ou si le stock n'en remplit aucun.
 */
export default function StockPacks({ quantity, unit, packagings }) {
  const text = stockBreakdown(quantity, unit, packagings);
  if (!text) return null;
  return <div className="stock-packs" title="Stock exprimé en conditionnements">= {text}</div>;
}
