import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { purchasesApi, suppliersApi } from '../../services/endpoints';
import { date, money, PAGE_SIZE } from '../../utils/format';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

const EMPTY = { name: '', contactName: '', phone: '', email: '', address: '', nif: '', stat: '', notes: '' };
const FIELDS = [['name', 'Raison sociale *'], ['contactName', 'Contact'], ['phone', 'Téléphone'], ['email', 'Email'],
  ['address', 'Adresse'], ['nif', 'NIF'], ['stat', 'STAT']];

export default function SuppliersPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'list';
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const search = useDebounce(term);
  const { data, loading, error, reload } = useAsync(() => suppliersApi.search({ search, page, size: PAGE_SIZE }), [search, page]);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  const save = async () => {
    try {
      if (editing.id) await suppliersApi.update(editing.id, editing); else await suppliersApi.create(editing);
      toast('Fournisseur enregistré');
      setEditing(null);
      reload();
    } catch (e) { toast(errorMessage(e), 'error'); }
  };
  const toggle = async (s) => {
    try { await suppliersApi.setStatus(s.id, !s.active); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <>
      <div className="page-header">
        <h1>Fournisseurs</h1>
        <button className="btn" onClick={() => setEditing(EMPTY)}>＋ Nouveau fournisseur</button>
      </div>
      <div className="tabs">
        <button className={tab === 'list' ? 'active' : ''} onClick={() => setParams({})}>Liste</button>
        <button className={tab === 'debts' ? 'active' : ''} onClick={() => setParams({ tab: 'debts' })}>Dettes fournisseurs</button>
      </div>
      {tab === 'debts' ? <Debts onOpen={setViewing} /> : (
        <div className="card">
          <div className="filters">
            <div className="field"><label htmlFor="ss">Recherche</label>
              <input id="ss" type="search" value={term} onChange={(e) => { setTerm(e.target.value); setPage(0); }} /></div>
          </div>
          <Loader loading={loading && !data} error={error}>
            <table>
              <thead><tr><th>Fournisseur</th><th>Contact</th><th>Téléphone</th><th>Email</th><th>Statut</th><th /></tr></thead>
              <tbody>
                {data?.content.length === 0 && <tr><td colSpan={6} className="empty">Aucun fournisseur</td></tr>}
                {data?.content.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong></td><td>{s.contactName}</td><td>{s.phone}</td><td>{s.email}</td>
                    <td>{s.active ? <Badge kind="ok" text="Actif" /> : <Badge kind="neutral" text="Inactif" />}</td>
                    <td className="actions">
                      <button className="btn btn-secondary btn-sm" onClick={() => setViewing(s)}>Historique</button>{' '}
                      <button className="btn btn-secondary btn-sm" onClick={() => setEditing(s)}>Modifier</button>{' '}
                      <button className="btn btn-secondary btn-sm" onClick={() => toggle(s)}>{s.active ? 'Désactiver' : 'Activer'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={data} onChange={setPage} />
          </Loader>
        </div>
      )}
      {editing && (
        <Modal title={editing.id ? 'Modifier le fournisseur' : 'Nouveau fournisseur'} onClose={() => setEditing(null)}
          footer={<><button className="btn btn-secondary" onClick={() => setEditing(null)}>Annuler</button>
            <button className="btn" disabled={!editing.name?.trim()} onClick={save}>Enregistrer</button></>}>
          <div className="form-grid">
            {FIELDS.map(([k, l]) => (
              <div className="field" key={k}><label htmlFor={`s-${k}`}>{l}</label>
                <input id={`s-${k}`} value={editing[k] || ''} onChange={(e) => setEditing({ ...editing, [k]: e.target.value })} /></div>
            ))}
            <div className="field full"><label htmlFor="s-notes">Notes</label>
              <textarea id="s-notes" value={editing.notes || ''} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></div>
          </div>
        </Modal>
      )}
      {viewing && <SupplierHistory supplier={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function Debts({ onOpen }) {
  const { data, loading, error } = useAsync(() => suppliersApi.debts(), []);
  return (
    <div className="card">
      <Loader loading={loading} error={error}>
        {data?.length === 0 ? <div className="empty">Aucune dette fournisseur</div> : (
          <table>
            <thead><tr><th>Fournisseur</th><th className="num">Achats</th><th className="num">Total</th><th className="num">Payé</th><th className="num">Reste dû</th><th /></tr></thead>
            <tbody>{data?.map((d) => (
              <tr key={d.supplierId}><td>{d.name}</td><td className="num">{d.purchasesCount}</td><td className="num">{money(d.totalPurchases)}</td>
                <td className="num">{money(d.totalPaid)}</td><td className="num strong danger">{money(d.balanceDue)}</td>
                <td className="actions"><button className="btn btn-secondary btn-sm" onClick={() => onOpen({ id: d.supplierId, name: d.name })}>Détail</button></td></tr>
            ))}</tbody>
          </table>
        )}
      </Loader>
    </div>
  );
}

function SupplierHistory({ supplier, onClose }) {
  const summary = useAsync(() => suppliersApi.summary(supplier.id), [supplier.id]);
  const [page, setPage] = useState(0);
  const purchases = useAsync(() => purchasesApi.search({ supplierId: supplier.id, page, size: PAGE_SIZE }), [supplier.id, page]);
  return (
    <Modal title={`Fournisseur : ${supplier.name}`} size="lg" onClose={onClose}>
      {summary.data && (
        <div className="grid grid-3 mb">
          <div className="stat"><div className="stat-label">Total approvisionné</div><div className="stat-value">{money(summary.data.totalPurchases)}</div></div>
          <div className="stat"><div className="stat-label">Total payé</div><div className="stat-value">{money(summary.data.totalPaid)}</div></div>
          <div className="stat"><div className="stat-label">Reste dû</div><div className="stat-value">{money(summary.data.balanceDue)}</div></div>
        </div>
      )}
      <Loader loading={purchases.loading} error={purchases.error}>
        <table>
          <thead><tr><th>Achat</th><th>Date</th><th className="num">Total</th><th className="num">Reste dû</th><th>Statut</th></tr></thead>
          <tbody>
            {purchases.data?.content.length === 0 && <tr><td colSpan={5} className="empty">Aucun achat</td></tr>}
            {purchases.data?.content.map((p) => (
              <tr key={p.id}><td><Link to={`/purchases/${p.id}`}>{p.reference}</Link></td><td>{date(p.orderDate)}</td>
                <td className="num">{money(p.totalAmount)}</td><td className="num">{money(p.balance)}</td><td><Badge value={p.status} /></td></tr>
            ))}
          </tbody>
        </table>
        <Pagination page={purchases.data} onChange={setPage} />
      </Loader>
    </Modal>
  );
}
