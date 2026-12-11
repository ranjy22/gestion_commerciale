import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync } from '../../hooks/useAsync';
import { reportsApi } from '../../services/endpoints';
import { firstOfMonth, money, qty, today, dateTime } from '../../utils/format';
import { DailyBarChart, HBarList } from '../../components/Charts';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

export default function DashboardPage() {
  const { isAdmin, isCashier } = useAuth();
  if (isAdmin) return <AdminDashboard />;
  return isCashier ? <CashierDashboard /> : <SellerDashboard />;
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

function SellerDashboard() {
  const { user } = useAuth();
  const { data: d, loading, error } = useAsync(() => reportsApi.sellerDashboard(), []);
  return (
    <>
      <div className="page-header">
        <h1>Bonjour {user.fullName}</h1>
        <Link className="btn btn-lg" to="/sales/new">＋ Nouvelle commande</Link>
      </div>
      <Loader loading={loading} error={error}>
        {d && (
          <>
            <div className="grid grid-4">
              <Stat label="Mes ventes payées aujourd'hui" value={money(d.todayRevenue)} sub={`${d.todayCount} vente(s)`} />
              <Stat label="Mes ventes payées ce mois" value={money(d.monthRevenue)} sub={`${d.monthCount} vente(s)`} />
              <Stat label="Commandes en attente à la caisse" value={d.pendingOrders} to="/sales?status=EN_ATTENTE" />
              <Stat label="Brouillons à transmettre" value={d.draftOrders} to="/sales?status=BROUILLON" />
            </div>
            <div className="card mt">
              <h2>Mes ventes des 14 derniers jours</h2>
              <DailyBarChart points={d.salesEvolution} height={200} />
            </div>
            <div className="mt"><RecentSales sales={d.recentSales} title="Mes dernières ventes" /></div>
          </>
        )}
      </Loader>
    </>
  );
}

function CashierDashboard() {
  const { user } = useAuth();
  const { data: d, loading, error } = useAsync(() => reportsApi.cashierDashboard(), []);
  return (
    <>
      <div className="page-header">
        <h1>Bonjour {user.fullName}</h1>
        <Link className="btn btn-success btn-lg" to="/caisse">Ouvrir la caisse</Link>
      </div>
      <Loader loading={loading} error={error}>
        {d && (
          <>
            <div className="grid grid-4">
              <Stat label="Commandes en attente" value={d.queueWaiting} to="/caisse" />
              <Stat label="En cours d'encaissement" value={d.queueInProgress} sub={`dont ${d.myInProgress} par vous`} to="/caisse" />
              <Stat label="Mes encaissements aujourd'hui" value={money(d.todayRevenue)} sub={`${d.todayCount} vente(s)`} />
              <Stat label="Raccourci" value={<Link to="/invoices">Réimprimer un ticket</Link>} />
            </div>
            <div className="grid grid-2 mt">
              <div className="card">
                <h2>Mes encaissements du jour par mode de paiement</h2>
                <HBarList items={d.todayByMethod} labelKey="label" valueKey="amount" />
              </div>
              <RecentSales sales={d.recentSales} title="Mes derniers encaissements" />
            </div>
          </>
        )}
      </Loader>
    </>
  );
}

function RecentSales({ sales, title = 'Dernières ventes' }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      {sales.length === 0 ? <div className="empty">Aucune vente</div> : (
        <table>
          <thead><tr><th>Référence</th><th>Date</th><th>Client</th><th className="num">Total</th><th>Paiement</th></tr></thead>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id}>
                <td><Link to={`/sales/${s.id}`}>{s.reference}</Link></td>
                <td>{dateTime(s.saleDate)}</td>
                <td>{s.customerName || <span className="muted">Client comptant</span>}</td>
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
