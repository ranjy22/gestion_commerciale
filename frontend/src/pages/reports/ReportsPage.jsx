import { useState } from 'react';
import { useAsync } from '../../hooks/useAsync';
import { reportsApi } from '../../services/endpoints';
import { firstOfMonth, money, qty, today } from '../../utils/format';
import Loader from '../../components/Loader';
import { DailyBarChart, HBarList } from '../../components/Charts';

/** Répartition du chiffre d'affaires entre vente au détail et vente en gros (lignes, avant remise globale). */
function SaleModeCard({ modes = [] }) {
  const total = modes.reduce((s, m) => s + Number(m.amount || 0), 0);
  const pct = (v) => (total > 0 ? `${((Number(v) / total) * 100).toFixed(1)} %` : '0 %');
  return (
    <div className="card">
      <h2>Répartition détail / gros</h2>
      {modes.length === 0 ? <p className="empty">Aucune vente</p> : (
        <>
          <HBarList items={modes} labelKey="label" valueKey="amount" />
          <table className="mt">
            <thead><tr><th>Mode</th><th className="num">Ventes concernées</th><th className="num">CA</th><th className="num">Part</th></tr></thead>
            <tbody>
              {modes.map((m) => (
                <tr key={m.label}><td>{m.label}</td><td className="num">{m.count}</td>
                  <td className="num">{money(m.amount)}</td><td className="num">{pct(m.amount)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ marginBottom: 0 }}>
            Une même vente peut contenir des cartons et des pièces : elle compte alors dans les deux lignes.
          </p>
        </>
      )}
    </div>
  );
}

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
              <SaleModeCard modes={r.bySaleMode} />
            </div>
            <div className="card mt">
              <h2>Top 20 des produits</h2>
              <p className="muted" style={{ marginTop: 0 }}>
                « Au détail » : vendu à l'unité. « En gros » : vendu par conditionnement (carton, paquet…).
                Les quantités en gros sont aussi converties en unité de base.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>#</th><th>Produit</th><th className="num">Au détail</th><th>En gros</th>
                      <th className="num">Total vendu</th><th className="num">CA détail</th><th className="num">CA gros</th><th className="num">CA total</th></tr>
                  </thead>
                  <tbody>
                    {r.topProducts.length === 0 && <tr><td colSpan={8} className="empty">Aucune vente</td></tr>}
                    {r.topProducts.map((p, i) => (
                      <tr key={p.productId}>
                        <td>{i + 1}</td>
                        <td>{p.name} <span className="muted">{p.sku}</span></td>
                        <td className="num">{Number(p.retailQuantity) > 0 ? `${qty(p.retailQuantity)} ${p.unit}` : <span className="muted">-</span>}</td>
                        <td>
                          {p.packagings.length === 0 && <span className="muted">-</span>}
                          {p.packagings.map((k) => (
                            <div key={`${k.name}-${k.factor}`}>
                              {qty(k.quantity)} {k.label} <span className="muted">= {qty(k.baseQuantity)} {p.unit}</span>
                            </div>
                          ))}
                        </td>
                        <td className="num">{qty(p.quantity)} {p.unit}</td>
                        <td className="num">{money(p.retailRevenue)}</td>
                        <td className="num">{money(p.wholesaleRevenue)}</td>
                        <td className="num">{money(p.revenue)}</td>
                      </tr>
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
