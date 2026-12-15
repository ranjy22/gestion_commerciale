import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { invoicesApi } from '../../services/endpoints';
import { dateTime, money, PAGE_SIZE } from '../../utils/format';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';
import PrintTicketModal from '../../components/PrintTicketModal';

export default function InvoicesPage() {
  const { isAdmin, canCashDesk } = useAuth();
  const [f, setF] = useState({ search: '', type: '', status: '', from: '', to: '', page: 0 });
  const search = useDebounce(f.search);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, page: k === 'page' ? v : 0 }));
  const { data, loading, error, reload } = useAsync(() => invoicesApi.search({ ...f, search, size: PAGE_SIZE }),
    [search, f.type, f.status, f.from, f.to, f.page]);
  const [ticket, setTicket] = useState(null);

  return (
    <>
      <div className="page-header"><h1>{canCashDesk ? 'Factures, tickets et avoirs' : 'Mes factures'}</h1></div>
      <div className="card">
        <div className="filters">
          <div className="field"><label htmlFor="i1">Recherche</label>
            <input id="i1" type="search" placeholder="N° facture ou vente" value={f.search} onChange={(e) => set('search', e.target.value)} /></div>
          <div className="field"><label htmlFor="i2">Type</label>
            <select id="i2" value={f.type} onChange={(e) => set('type', e.target.value)}>
              <option value="">Tous</option><option value="FACTURE">Factures</option><option value="AVOIR">Avoirs</option></select></div>
          <div className="field"><label htmlFor="i3">Statut</label>
            <select id="i3" value={f.status} onChange={(e) => set('status', e.target.value)}>
              <option value="">Tous</option><option value="EMISE">Émise</option><option value="ANNULEE">Annulée</option></select></div>
          <div className="field"><label htmlFor="i4">Du</label><input id="i4" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></div>
          <div className="field"><label htmlFor="i5">Au</label><input id="i5" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></div>
        </div>
        <Loader loading={loading && !data} error={error}>
          <table>
            <thead><tr><th>Numéro</th><th>Type</th><th>Date</th><th>Vente</th><th>Client</th>{canCashDesk && <th>Vendeur</th>}
              <th className="num">Montant</th><th className="num">Reste</th><th>Statut</th><th className="num">Impr.</th><th /></tr></thead>
            <tbody>
              {data?.content.length === 0 && <tr><td colSpan={11} className="empty">Aucune facture</td></tr>}
              {data?.content.map((i) => (
                <tr key={i.id}>
                  <td><strong>{i.number}</strong>{i.originalInvoiceNumber && <div className="muted">sur {i.originalInvoiceNumber}</div>}</td>
                  <td><Badge value={i.type} /></td><td>{dateTime(i.issueDate)}</td>
                  <td><Link to={`/sales/${i.saleId}`}>{i.saleReference}</Link></td>
                  <td>{i.customerName || <span className="muted">Client comptant</span>}</td>
                  {canCashDesk && <td>{i.sellerName}</td>}
                  <td className="num">{money(i.totalAmount)}</td>
                  <td className="num">{i.type === 'FACTURE' && i.status === 'EMISE' && Number(i.balance) > 0 ? money(i.balance) : '-'}</td>
                  <td><Badge value={i.status} /></td>
                  <td className="num">{i.printCount}</td>
                  <td className="actions">{canCashDesk && (
                    <button className="btn btn-secondary btn-sm" onClick={() => setTicket(i.id)}>🖨 Ticket</button>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={data} onChange={(p) => set('page', p)} />
        </Loader>
      </div>
      {ticket && <PrintTicketModal invoiceId={ticket} onClose={() => { setTicket(null); reload(); }} />}
    </>
  );
}
