import { money } from '../utils/format';

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/**
 * Prix d'un produit à l'unité de base et par conditionnement actif, à égalité de lecture :
 *   Pièce          1 000 Ar
 *   Carton de 24  21 600 Ar  (soit 900 Ar / pièce)
 * `price` est le prix d'une unité de base ; `packPrice(pk)` donne celui d'un conditionnement
 * (par défaut son prix de vente).
 */
export default function PriceList({ unit, price, packagings, packPrice = (pk) => pk.salePrice, showPerUnit = true }) {
  const packs = (packagings || []).filter((pk) => pk.active !== false);
  return (
    <div className="price-list">
      <div className="price-row">
        <span className="price-unit">{capitalize(unit) || 'Unité'}</span>
        <strong>{money(price)}</strong>
      </div>
      {packs.map((pk) => {
        const p = Number(packPrice(pk) || 0);
        const perUnit = Number(pk.factor) > 0 ? p / Number(pk.factor) : 0;
        return (
          <div key={pk.id ?? pk.label} className="price-row">
            <span className="price-unit">{pk.label}</span>
            <strong>{money(p)}</strong>
            {showPerUnit && Number(pk.factor) > 1 && (
              <span className="price-hint">soit {money(Math.round(perUnit * 100) / 100)} / {unit}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
