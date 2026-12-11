import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { salesApi, usersApi } from '../../services/endpoints';
import { dateTime, money } from '../../utils/format';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

export default function SalesPage() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [f, setF] = useState({
    search: '', status: '', paymentStatus: params.get('paymentStatus') || '', sellerId: '',
    cancelRequested: params.get('cancelRequested') || '', from: '', to: '', page: 0,
  });
  const search = useDebounce(f.search);
  const sellers = useAsync(() => (isAdmin ? usersApi.list() : Promise.resolve([])), [isAdmin]);
  const { data, loading, error } = useAsync(() => salesApi.search({ ...f, search, size: 20 }),
    [search, f.status, f.paymentStatus, f.sellerId, f.cancelRequested, f.from, f.to, f.page]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, page: k === 'page' ? v : 0 }));

  return (
    <>
      <div className="page-header">
        <h1>{isAdmin ? 'Ventes' : 'Historique de mes ventes'}</h1>
        <Link className="btn" to="/sales/new">＋ Nouvelle vente</Link>
      </div>
      <div className="card">
        <div className="filters">
          <div className="field"><label htmlFor="s1">Recherche</label>
            <input id="s1" type="search" placeholder="Référence ou client" value={f.search} onChange={(e) => set('search', e.target.value)} /></div>
          <div className="field"><label htmlFor="s2">Statut</label>
            <select id="s2" value={f.status} onChange={(e) => set('status', e.target.value)}>
              <option value="">Tous</option><option value="VALIDEE">Validée</option><option value="ANNULEE">Annulée</option></select></div>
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
              <thead><tr><th>Référence</th><th>Date</th><th>Client</th>{isAdmin && <th>Vendeur</th>}
                <th className="num">Total</th><th className="num">Payé</th><th className="num">Reste</th><th>Statut</th></tr></thead>
              <tbody>
                {data?.content.length === 0 && <tr><td colSpan={8} className="empty">Aucune vente</td></tr>}
                {data?.content.map((s) => (
                  <tr key={s.id} className="row-clickable" onClick={() => navigate(`/sales/${s.id}`)}>
                    <td><Link to={`/sales/${s.id}`}>{s.reference}</Link></td>
                    <td>{dateTime(s.saleDate)}</td>
                    <td>{s.customerName || <span className="muted">Client comptant</span>}</td>
                    {isAdmin && <td>{s.sellerName}</td>}
                    <td className="num">{money(s.totalAmount)}</td>
                    <td className="num">{money(s.amountPaid)}</td>
                    <td className="num">{s.status === 'VALIDEE' && Number(s.balance) > 0 ? <strong className="danger">{money(s.balance)}</strong> : '—'}</td>
                    <td>
                      {s.status === 'ANNULEE' ? <Badge value="ANNULEE" /> : <Badge value={s.paymentStatus} />}{' '}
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
