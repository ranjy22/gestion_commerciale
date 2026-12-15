import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { purchasesApi, suppliersApi } from '../../services/endpoints';
import { date, money, LABELS, PAGE_SIZE } from '../../utils/format';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

const STATUSES = ['BROUILLON', 'EN_ATTENTE_VALIDATION', 'COMMANDE', 'PARTIELLEMENT_RECEPTIONNE', 'RECEPTIONNE', 'ANNULE'];

export default function PurchasesPage() {
  const navigate = useNavigate();
  const [f, setF] = useState({ search: '', status: '', supplierId: '', from: '', to: '', page: 0 });
  const search = useDebounce(f.search);
  const suppliers = useAsync(() => suppliersApi.search({ size: 200 }), []);
  const { data, loading, error } = useAsync(() => purchasesApi.search({ ...f, search, size: PAGE_SIZE }),
    [search, f.status, f.supplierId, f.from, f.to, f.page]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, page: k === 'page' ? v : 0 }));

  return (
    <>
      <div className="page-header">
        <h1>Achats</h1>
        <Link className="btn" to="/purchases/new">＋ Nouvelle commande</Link>
      </div>
      <div className="card">
        <div className="filters">
          <div className="field"><label htmlFor="a1">Référence</label>
            <input id="a1" type="search" value={f.search} onChange={(e) => set('search', e.target.value)} /></div>
          <div className="field"><label htmlFor="a2">Statut</label>
            <select id="a2" value={f.status} onChange={(e) => set('status', e.target.value)}>
              <option value="">Tous</option>{STATUSES.map((s) => <option key={s} value={s}>{LABELS[s]}</option>)}</select></div>
          <div className="field"><label htmlFor="a3">Fournisseur</label>
            <select id="a3" value={f.supplierId} onChange={(e) => set('supplierId', e.target.value)}>
              <option value="">Tous</option>{suppliers.data?.content.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div className="field"><label htmlFor="a4">Du</label><input id="a4" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></div>
          <div className="field"><label htmlFor="a5">Au</label><input id="a5" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></div>
        </div>
        <Loader loading={loading && !data} error={error}>
          <table>
            <thead><tr><th>Référence</th><th>Date</th><th>Fournisseur</th><th className="num">Total</th>
              <th className="num">Payé</th><th className="num">Reste dû</th><th>Statut</th></tr></thead>
            <tbody>
              {data?.content.length === 0 && <tr><td colSpan={7} className="empty">Aucun achat</td></tr>}
              {data?.content.map((p) => (
                <tr key={p.id} className="row-clickable" onClick={() => navigate(`/purchases/${p.id}`)}>
                  <td><Link to={`/purchases/${p.id}`}>{p.reference}</Link></td>
                  <td>{date(p.orderDate)}</td><td>{p.supplierName}</td>
                  <td className="num">{money(p.totalAmount)}</td><td className="num">{money(p.amountPaid)}</td>
                  <td className="num">{money(p.balance)}</td><td><Badge value={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={data} onChange={(p) => set('page', p)} />
        </Loader>
      </div>
    </>
  );
}
