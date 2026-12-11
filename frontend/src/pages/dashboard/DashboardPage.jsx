import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync } from '../../hooks/useAsync';
import { reportsApi } from '../../services/endpoints';
import { firstOfMonth, money, qty, today, dateTime } from '../../utils/format';
import { DailyBarChart, HBarList } from '../../components/Charts';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

export default function DashboardPage() {
  const { isAdmin } = useAuth();
  return isAdmin ? <AdminDashboard /> : <SellerDashboard />;
}

function Stat({ label, value, sub, to }) {
  const body = (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
  return to ? <Link to={to} style={{ color: 'inherit', textDecoration: 'none' }}>{body}</Link> : body;
}

function AdminDashboard() {
  const [range, setRange] = useState({ from: firstOfMonth(), to: today() });
  const { data: d, loading, error } = useAsync(() => reportsApi.adminDashboard(range), [range.from, range.to]);

  return (
    <>
      <div className="page-header">
        <h1>Tableau de bord</h1>
        <div className="filters" style={{ margin: 0 }}>
          <div className="field"><label htmlFor="df">Du</label>
            <input id="df" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></div>
          <div className="field"><label htmlFor="dt">Au</label>
            <input id="dt" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></div>
        </div>
      </div>
      <Loader loading={loading && !d} error={error}>
        {d && (
          <>
            {d.pendingOrders > 0 && (
              <div className="alert alert-info flex">
                <span>₳ {d.pendingOrders} commande(s) en attente d'encaissement à la caisse.</span>
                <span className="spacer" />
                <Link className="btn btn-success btn-sm" to="/caisse">Ouvrir la caisse</Link>
              </div>
            )}
            {d.pendingCancelRequests > 0 && (
              <div className="alert alert-warn">
                ⚠ {d.pendingCancelRequests} demande(s) d'annulation de vente en attente —{' '}
                <Link to="/sales?cancelRequested=true">les traiter</Link>
              </div>
            )}
            <div className="grid grid-4">
              <Stat label="Chiffre d'affaires" value={money(d.revenue)} sub={`Panier moyen ${money(d.averageBasket)}`} />
              <Stat label="Nombre de ventes" value={d.salesCount} to="/sales" />
              <Stat label="Marge commerciale estimée" value={money(d.estimatedMargin)}
                sub={Number(d.revenue) > 0 ? `${((d.estimatedMargin / d.revenue) * 100).toFixed(1)} % du CA` : null} />
              <Stat label="Total des achats" value={money(d.purchasesTotal)} to="/purchases" />
              <Stat label="Encaissements" value={money(d.cashIn)} sub={`Décaissements ${money(d.cashOut)}`} to="/payments" />
              <Stat label="Créances clients" value={money(d.customerDebts)} to="/customers?tab=debts" />
              <Stat label="Dettes fournisseurs" value={money(d.supplierDebts)} to="/suppliers?tab=debts" />
              <Stat label="Produits actifs" value={d.productsCount}
                sub={`${d.outOfStockCount} en rupture · ${d.lowStockCount} sous le seuil`} to="/stock" />
            </div>

            <div className="card mt">
              <h2>Évolution des ventes — chiffre d'affaires par jour</h2>
              <DailyBarChart points={d.salesEvolution} />
            </div>

            <div className="grid grid-2 mt">
              <div className="card">
                <h2>Produits les plus vendus</h2>
                <HBarList items={d.topProducts} labelKey="name" valueKey="revenue" subKey="quantity" />
              </div>
              <div className="card">
                <h2>Ventes par vendeur</h2>
                <HBarList items={d.salesBySeller} labelKey="label" valueKey="amount" />
              </div>
            </div>

            <div className="grid grid-2 mt">
              <div className="card">
                <h2>Alertes de stock</h2>
                {d.stockAlerts.length === 0 ? <div className="empty">Aucune alerte</div> : (
                  <table>
                    <thead><tr><th>Produit</th><th className="num">Stock</th><th className="num">Seuil</th><th>État</th></tr></thead>
                    <tbody>
                      {d.stockAlerts.map((a) => (
                        <tr key={a.productId}>
                          <td>{a.name} <span className="muted">{a.sku}</span></td>
                          <td className="num">{qty(a.quantity)} {a.unit}</td>
                          <td className="num">{qty(a.minStock)}</td>
                          <td>{Number(a.quantity) <= 0 ? <Badge kind="bad" text="⛔ Rupture" /> : <Badge kind="warn" text="⚠ Stock faible" />}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <RecentSales sales={d.recentSales} />
            </div>
          </>
        )}
      </Loader>
    </>
  );
}

/** Tableau de bord du vendeur : ses commandes uniquement, actualisé automatiquement. */
function SellerDashboard() {
  const { user } = useAuth();
  const { data: d, loading, error, reload } = useAsync(() => reportsApi.sellerDashboard(), []);
  useEffect(() => {
    const t = setInterval(reload, 15000); // les statuts « Payée » apparaissent sans recharger la page
    return () => clearInterval(t);
  }, [reload]);
  return (
    <>
      <div className="page-header">
        <h1>Bonjour {user.fullName}</h1>
        <Link className="btn btn-success btn-lg" to="/sales/new">＋ Nouvelle commande</Link>
      </div>
      <Loader loading={loading && !d} error={error}>
        {d && (
          <>
            <div className="grid grid-4">
              <Stat label="Commandes aujourd'hui" value={d.todayOrders} to="/sales" />
              <Stat label="En attente de paiement" value={d.pendingOrders} to="/sales?status=EN_ATTENTE" />
              <Stat label="Payées aujourd'hui" value={d.paidToday} sub={money(d.paidTodayAmount)} to="/sales?status=PAYEE" />
              <Stat label="Annulées aujourd'hui" value={d.cancelledToday} to="/sales?status=ANNULEE" />
            </div>
            {d.draftOrders > 0 && (
              <div className="alert alert-warn mt">
                {d.draftOrders} ancienne(s) commande(s) en brouillon, non transmise(s) à la caisse —{' '}
                <Link to="/sales?status=BROUILLON">les voir</Link>
              </div>
            )}
            <div className="mt"><RecentSales sales={d.recentSales} title="Dernières commandes" compact /></div>
          </>
        )}
      </Loader>
    </>
  );
}

function RecentSales({ sales, title = 'Dernières ventes', compact }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      {sales.length === 0 ? <div className="empty">Aucune commande</div> : (
        <table>
          <thead><tr><th>Référence</th><th>Date</th>{!compact && <th>Client</th>}<th className="num">Montant</th><th>Statut</th></tr></thead>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id}>
                <td><Link to={`/sales/${s.id}`}>{s.reference}</Link></td>
                <td>{dateTime(s.saleDate)}</td>
                {!compact && <td>{s.customerName || <span className="muted">Client comptant</span>}</td>}
                <td className="num">{money(s.totalAmount)}</td>
                <td><Badge value={s.status} />{s.status === 'PAYEE' && s.paymentStatus !== 'PAYEE' && <> <Badge value={s.paymentStatus} /></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
