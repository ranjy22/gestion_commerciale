import { useState } from 'react';
import { useAsync } from '../../hooks/useAsync';
import { reportsApi } from '../../services/endpoints';
import { firstOfMonth, money, qty, today } from '../../utils/format';
import Loader from '../../components/Loader';
import { DailyBarChart, HBarList } from '../../components/Charts';

export default function ReportsPage() {
  const [range, setRange] = useState({ from: firstOfMonth(), to: today() });
  const { data: r, loading, error } = useAsync(() => reportsApi.sales(range), [range.from, range.to]);

  return (
    <>
      <div className="page-header">
        <h1>Rapports de ventes</h1>
        <div className="filters" style={{ margin: 0 }}>
          <div className="field"><label htmlFor="rf">Du</label><input id="rf" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></div>
          <div className="field"><label htmlFor="rt">Au</label><input id="rt" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></div>        </div>
      </div>
      <Loader loading={loading && !r} error={error}>
        {r && (
          <>
            <div className="grid grid-4">
              <div className="stat"><div className="stat-label">Chiffre d'affaires</div><div className="stat-value">{money(r.revenue)}</div><div className="stat-sub">{r.salesCount} vente(s) · {r.cancelledCount} annulée(s)</div></div>
              <div className="stat"><div className="stat-label">Coût des marchandises vendues</div><div className="stat-value">{money(r.cost)}</div></div>
              <div className="stat"><div className="stat-label">Marge brute estimée</div><div className="stat-value">{money(r.margin)}</div>
                <div className="stat-sub">{Number(r.revenue) > 0 ? `${((r.margin / r.revenue) * 100).toFixed(1)} % du CA` : ''}</div></div>
              <div className="stat"><div className="stat-label">Remises accordées</div><div className="stat-value">{money(r.discounts)}</div></div>
            </div>
            <div className="card mt"><h2>Chiffre d'affaires par jour</h2><DailyBarChart points={r.evolution} /></div>
            <div className="grid grid-2 mt">
              <div className="card"><h2>Ventes par catégorie</h2><HBarList items={r.byCategory} labelKey="label" valueKey="amount" /></div>
              <div className="card"><h2>Ventes par vendeur</h2><HBarList items={r.bySeller} labelKey="label" valueKey="amount" /></div>
            </div>
            <div className="grid grid-2 mt">
              <div className="card"><h2>Encaissements nets par mode de paiement</h2><HBarList items={r.byPaymentMethod} labelKey="label" valueKey="amount" /></div>
              <div className="card">
                <h2>Top 20 des produits</h2>
                <table>
                  <thead><tr><th>#</th><th>Produit</th><th className="num">Quantité</th><th className="num">CA</th></tr></thead>
                  <tbody>
                    {r.topProducts.length === 0 && <tr><td colSpan={4} className="empty">Aucune vente</td></tr>}
                    {r.topProducts.map((p, i) => (
                      <tr key={p.productId}><td>{i + 1}</td><td>{p.name} <span className="muted">{p.sku}</span></td>
                        <td className="num">{qty(p.quantity)}</td><td className="num">{money(p.revenue)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </Loader>
    </>
  );
}
