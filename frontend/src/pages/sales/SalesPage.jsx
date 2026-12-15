import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { reportsApi, salesApi, usersApi } from '../../services/endpoints';
import { dateTime, label, money, today, PAGE_SIZE } from '../../utils/format';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

export default function SalesPage() {
  const { isAdmin, canCashDesk } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [f, setF] = useState({
    search: '', status: params.get('status') || '', paymentStatus: params.get('paymentStatus') || '', sellerId: '',
    cancelRequested: params.get('cancelRequested') || '', from: '', to: '', page: 0,
  });
  const search = useDebounce(f.search);
  const sellers = useAsync(() => (isAdmin ? usersApi.list() : Promise.resolve([])), [isAdmin]);
  const { data, loading, error, reload } = useAsync(() => salesApi.search({ ...f, search, size: PAGE_SIZE }),
    [search, f.status, f.paymentStatus, f.sellerId, f.cancelRequested, f.from, f.to, f.page]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, page: k === 'page' ? v : 0 }));
  /** Applique plusieurs filtres d'un coup (résumé du jour cliquable). */
  const applyFilters = (values) => setF((x) => ({ ...x, search: '', status: '', paymentStatus: '', from: '', to: '', ...values, page: 0 }));

  // Vendeur : les statuts « Payée » apparaissent sans recharger la page
  useEffect(() => {
    if (canCashDesk) return undefined;
    const t = setInterval(reload, 15000);
    return () => clearInterval(t);
  }, [canCashDesk, reload]);

  return (
    <>
      <div className="page-header">
        <h1>{canCashDesk ? 'Commandes et ventes' : 'Mes commandes'}</h1>
        <div className="actions">
          {canCashDesk && <Link className="btn btn-success" to="/caisse">Ouvrir la caisse</Link>}
          {!canCashDesk || isAdmin ? <Link className="btn" to="/sales/new">＋ Nouvelle commande</Link> : null}
        </div>
      </div>
      {!canCashDesk && <SellerToday filters={f} onFilter={applyFilters} />}
      <div className="card">
        <div className="filters">
          <div className="field"><label htmlFor="s1">Recherche</label>
            <input id="s1" type="search" placeholder="Référence ou client" value={f.search} onChange={(e) => set('search', e.target.value)} /></div>
          <div className="field"><label htmlFor="s2">Statut</label>
            <select id="s2" value={f.status} onChange={(e) => set('status', e.target.value)}>
              <option value="">Tous</option>
              {['BROUILLON', 'EN_ATTENTE', 'EN_COURS_PAIEMENT', 'PAYEE', 'ANNULEE', 'REMBOURSEE'].map((st) => (
                <option key={st} value={st}>{label(st)}</option>))}
            </select></div>
          <div className="field"><label htmlFor="s3">Paiement</label>
            <select id="s3" value={f.paymentStatus} onChange={(e) => set('paymentStatus', e.target.value)}>
              <option value="">Tous</option><option value="PAYEE">Payée</option><option value="PARTIELLE">Partielle</option><option value="NON_PAYEE">Non payée</option></select></div>
          {isAdmin && (
            <>
              <div className="field"><label htmlFor="s4">Vendeur</label>
                <select id="s4" value={f.sellerId} onChange={(e) => set('sellerId', e.target.value)}>
                  <option value="">Tous</option>{sellers.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></div>
              <label className="checkbox"><input type="checkbox" checked={f.cancelRequested === 'true'}
                onChange={(e) => set('cancelRequested', e.target.checked ? 'true' : '')} /> Demandes d'annulation</label>
            </>
          )}
          <div className="field"><label htmlFor="s5">Du</label><input id="s5" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></div>
          <div className="field"><label htmlFor="s6">Au</label><input id="s6" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></div>
        </div>
        <Loader loading={loading && !data} error={error}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Référence</th><th>Date</th><th>Client</th>{canCashDesk && <th>Vendeur</th>}<th>Encaissé par</th>
                <th className="num">Total</th><th className="num">Payé</th><th className="num">Reste</th><th>Statut</th></tr></thead>
              <tbody>
                {data?.content.length === 0 && <tr><td colSpan={9} className="empty">Aucune commande</td></tr>}
                {data?.content.map((s) => (
                  <tr key={s.id} className="row-clickable" onClick={() => navigate(`/sales/${s.id}`)}>
                    <td><Link to={`/sales/${s.id}`}>{s.reference}</Link></td>
                    <td>{dateTime(s.saleDate)}</td>
                    <td>{s.customerName || <span className="muted">Client comptant</span>}</td>
                    {canCashDesk && <td>{s.sellerName}</td>}
                    <td>{s.cashierName || <span className="muted">-</span>}</td>
                    <td className="num">{money(s.totalAmount)}</td>
                    <td className="num">{money(s.amountPaid)}</td>
                    <td className="num">{s.status === 'PAYEE' && Number(s.balance) > 0 ? <strong className="danger">{money(s.balance)}</strong> : '-'}</td>
                    <td>
                      <Badge value={s.status} />{' '}
                      {s.status === 'PAYEE' && s.paymentStatus !== 'PAYEE' && <Badge value={s.paymentStatus} />}{' '}
                      {s.cancelRequested && <Badge kind="warn" text="⚠ Annulation demandée" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data} onChange={(p) => set('page', p)} />
        </Loader>
      </div>
    </>
  );
}

/**
 * Résumé du jour du vendeur (remplace son ancien tableau de bord) : chaque chiffre filtre la liste.
 * Actualisé toutes les 15 secondes pour voir les commandes passer à « Payée ».
 */
function SellerToday({ filters, onFilter }) {
  const { data: d, reload } = useAsync(() => reportsApi.sellerDashboard(), []);
  useEffect(() => {
    const t = setInterval(reload, 15000);
    return () => clearInterval(t);
  }, [reload]);
  if (!d) return null;

  const day = today();
  const chips = [
    { key: 'today', text: `${d.todayOrders} commande(s) aujourd'hui`, values: { from: day, to: day } },
    { key: 'pending', text: `${d.pendingOrders} en attente de paiement`, values: { status: 'EN_ATTENTE' }, tone: d.pendingOrders > 0 ? 'warn' : '' },
    { key: 'paid', text: `${d.paidToday} payée(s) aujourd'hui · ${money(d.paidTodayAmount)}`, values: { status: 'PAYEE', from: day, to: day }, tone: 'ok' },
    { key: 'cancelled', text: `${d.cancelledToday} annulée(s) aujourd'hui`, values: { status: 'ANNULEE', from: day, to: day } },
  ];
  const isActive = (v) => Object.entries({ status: '', from: '', to: '', ...v }).every(([k, x]) => (filters[k] || '') === x);

  return (
    <div className="seller-today mb">
      <div className="today-chips" role="group" aria-label="Résumé du jour">
        {chips.map((c) => {
          const active = isActive(c.values);
          return (
            <button key={c.key} type="button" className={`today-chip ${c.tone || ''} ${active ? 'active' : ''}`}
              aria-pressed={active} onClick={() => onFilter(active ? {} : c.values)}
              title={active ? 'Afficher toutes mes commandes' : 'Filtrer la liste'}>{c.text}</button>
          );
        })}
      </div>
      {d.draftOrders > 0 && (
        <div className="alert alert-warn mt">
          {d.draftOrders} ancienne(s) commande(s) en brouillon, non transmise(s) à la caisse :{' '}
          <button type="button" className="btn btn-link" onClick={() => onFilter({ status: 'BROUILLON' })}>les voir</button>
        </div>
      )}
    </div>
  );
}
