import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { customersApi, salesApi } from '../../services/endpoints';
import { dateTime, money, PAGE_SIZE } from '../../utils/format';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

const EMPTY = { name: '', phone: '', email: '', address: '', nif: '', stat: '', notes: '' };

export default function CustomersPage() {
  const { isAdmin, can } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'list';
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const search = useDebounce(term);
  const { data, loading, error, reload } = useAsync(() => customersApi.search({ search, page, size: PAGE_SIZE }), [search, page]);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  const save = async () => {
    try {
      if (editing.id) await customersApi.update(editing.id, editing); else await customersApi.create(editing);
      toast('Client enregistré');
      setEditing(null);
      reload();
    } catch (e) { toast(errorMessage(e), 'error'); }
  };
  const toggle = async (c) => {
    try { await customersApi.setStatus(c.id, !c.active); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <>
      <div className="page-header">
        <h1>Clients</h1>
        {can('CLIENT_CREER') && <button className="btn" onClick={() => setEditing(EMPTY)}>＋ Nouveau client</button>}
      </div>
      {isAdmin && (
        <div className="tabs">
          <button className={tab === 'list' ? 'active' : ''} onClick={() => setParams({})}>Liste</button>
          <button className={tab === 'debts' ? 'active' : ''} onClick={() => setParams({ tab: 'debts' })}>Créances clients</button>
        </div>
      )}
      {tab === 'debts' && isAdmin ? <Debts onOpen={setViewing} /> : (
        <div className="card">
          <div className="filters">
            <div className="field"><label htmlFor="cs">Recherche</label>
              <input id="cs" type="search" placeholder="Nom, téléphone, email" value={term} onChange={(e) => { setTerm(e.target.value); setPage(0); }} /></div>
          </div>
          <Loader loading={loading && !data} error={error}>
            <table>
              <thead><tr><th>Nom</th><th>Téléphone</th><th>Email</th><th>Adresse</th>{isAdmin && <th>Statut</th>}<th /></tr></thead>
              <tbody>
                {data?.content.length === 0 && <tr><td colSpan={6} className="empty">Aucun client</td></tr>}
                {data?.content.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong></td><td>{c.phone}</td><td>{c.email}</td><td>{c.address}</td>
                    {isAdmin && <td>{c.active ? <Badge kind="ok" text="Actif" /> : <Badge kind="neutral" text="Inactif" />}</td>}
                    <td className="actions">
                      <button className="btn btn-secondary btn-sm" onClick={() => setViewing(c)}>Historique</button>{' '}
                      {can('CLIENT_MODIFIER') && <button className="btn btn-secondary btn-sm" onClick={() => setEditing(c)}>Modifier</button>}{' '}
                      {isAdmin && <button className="btn btn-secondary btn-sm" onClick={() => toggle(c)}>{c.active ? 'Désactiver' : 'Activer'}</button>}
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
        <Modal title={editing.id ? 'Modifier le client' : 'Nouveau client'} onClose={() => setEditing(null)}
          footer={<><button className="btn btn-secondary" onClick={() => setEditing(null)}>Annuler</button>
            <button className="btn" disabled={!editing.name?.trim()} onClick={save}>Enregistrer</button></>}>
          <div className="form-grid">
            {[['name', 'Nom *'], ['phone', 'Téléphone'], ['email', 'Email'], ['address', 'Adresse'], ['nif', 'NIF'], ['stat', 'STAT']].map(([k, l]) => (
              <div className="field" key={k}><label htmlFor={`c-${k}`}>{l}</label>
                <input id={`c-${k}`} value={editing[k] || ''} onChange={(e) => setEditing({ ...editing, [k]: e.target.value })} /></div>
            ))}
            <div className="field full"><label htmlFor="c-notes">Notes</label>
              <textarea id="c-notes" value={editing.notes || ''} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></div>
          </div>
        </Modal>
      )}
      {viewing && <CustomerHistory customer={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function Debts({ onOpen }) {
  const { data, loading, error } = useAsync(() => customersApi.debts(), []);
  return (
    <div className="card">
      <Loader loading={loading} error={error}>
        {data?.length === 0 ? <div className="empty">Aucune créance client</div> : (
          <table>
            <thead><tr><th>Client</th><th className="num">Ventes</th><th className="num">Total acheté</th><th className="num">Payé</th><th className="num">Reste dû</th><th /></tr></thead>
            <tbody>{data?.map((d) => (
              <tr key={d.customerId}><td>{d.name}</td><td className="num">{d.salesCount}</td><td className="num">{money(d.totalPurchases)}</td>
                <td className="num">{money(d.totalPaid)}</td><td className="num strong danger">{money(d.balanceDue)}</td>
                <td className="actions"><button className="btn btn-secondary btn-sm" onClick={() => onOpen({ id: d.customerId, name: d.name })}>Détail</button></td></tr>
            ))}</tbody>
          </table>
        )}
      </Loader>
    </div>
  );
}

function CustomerHistory({ customer, onClose }) {
  const { isAdmin } = useAuth();
  const summary = useAsync(() => (isAdmin ? customersApi.summary(customer.id) : Promise.resolve(null)), [customer.id]);
  const [page, setPage] = useState(0);
  const sales = useAsync(() => salesApi.search({ customerId: customer.id, page, size: PAGE_SIZE }), [customer.id, page]);
  return (
    <Modal title={`Client : ${customer.name}`} size="lg" onClose={onClose}>
      {summary.data && (
        <div className="grid grid-3 mb">
          <div className="stat"><div className="stat-label">Total acheté</div><div className="stat-value">{money(summary.data.totalPurchases)}</div><div className="stat-sub">{summary.data.salesCount} vente(s)</div></div>
          <div className="stat"><div className="stat-label">Total payé</div><div className="stat-value">{money(summary.data.totalPaid)}</div></div>
          <div className="stat"><div className="stat-label">Reste dû</div><div className="stat-value">{money(summary.data.balanceDue)}</div></div>
        </div>
      )}
      {!isAdmin && <p className="muted">Seules vos propres ventes à ce client sont affichées.</p>}
      <Loader loading={sales.loading} error={sales.error}>
        <table>
          <thead><tr><th>Vente</th><th>Date</th><th className="num">Total</th><th className="num">Reste</th><th>Statut</th></tr></thead>
          <tbody>
            {sales.data?.content.length === 0 && <tr><td colSpan={5} className="empty">Aucun achat</td></tr>}
            {sales.data?.content.map((s) => (
              <tr key={s.id}><td><Link to={`/sales/${s.id}`}>{s.reference}</Link></td><td>{dateTime(s.saleDate)}</td>
                <td className="num">{money(s.totalAmount)}</td><td className="num">{s.status === 'VALIDEE' ? money(s.balance) : '-'}</td>
                <td>{s.status === 'ANNULEE' ? <Badge value="ANNULEE" /> : <Badge value={s.paymentStatus} />}</td></tr>
            ))}
          </tbody>
        </table>
        <Pagination page={sales.data} onChange={setPage} />
      </Loader>
    </Modal>
  );
}
