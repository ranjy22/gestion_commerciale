import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { paymentsApi } from '../../services/endpoints';
import { dateTime, firstOfMonth, label, money, today } from '../../utils/format';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';
import ReasonDialog from '../../components/ReasonDialog';
import PrintTicketModal from '../../components/PrintTicketModal';

export default function PaymentsPage() {
  const { isAdmin, can } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ direction: '', status: '', methodId: '', from: firstOfMonth(), to: today(), page: 0 });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, page: k === 'page' ? v : 0 }));
  const methods = useAsync(() => paymentsApi.methods(), []);
  const { data, loading, error, reload } = useAsync(() => paymentsApi.search({ ...f, size: 25 }),
    [f.direction, f.status, f.methodId, f.from, f.to, f.page]);
  const summary = useAsync(() => (isAdmin ? paymentsApi.summary({ from: f.from, to: f.to }) : Promise.resolve(null)), [isAdmin, f.from, f.to]);
  const [cancelling, setCancelling] = useState(null);
  const [receipt, setReceipt] = useState(null);

  const cancel = async (reason) => {
    try { await paymentsApi.cancel(cancelling.id, reason); toast('Paiement annulé'); setCancelling(null); reload(); summary.reload(); }
    catch (e) { toast(errorMessage(e), 'error'); }
  };

  const totals = (dir) => (summary.data || []).filter((s) => s.direction === dir).reduce((a, s) => a + Number(s.total), 0);

  return (
    <>
      <div className="page-header"><h1>{isAdmin ? 'Paiements' : 'Mes encaissements et reçus'}</h1></div>
      {isAdmin && summary.data && (
        <div className="grid grid-3 mb">
          <div className="stat"><div className="stat-label">Encaissements</div><div className="stat-value">{money(totals('ENCAISSEMENT'))}</div>
            <div className="stat-sub">{summary.data.filter((s) => s.direction === 'ENCAISSEMENT').map((s) => `${s.paymentMethod} ${money(s.total)}`).join(' · ')}</div></div>
          <div className="stat"><div className="stat-label">Décaissements</div><div className="stat-value">{money(totals('DECAISSEMENT'))}</div>
            <div className="stat-sub">{summary.data.filter((s) => s.direction === 'DECAISSEMENT').map((s) => `${s.paymentMethod} ${money(s.total)}`).join(' · ')}</div></div>
          <div className="stat"><div className="stat-label">Solde de trésorerie (période)</div><div className="stat-value">{money(totals('ENCAISSEMENT') - totals('DECAISSEMENT'))}</div></div>
        </div>
      )}
      <div className="card">
        <div className="filters">
          <div className="field"><label htmlFor="p1">Type</label>
            <select id="p1" value={f.direction} onChange={(e) => set('direction', e.target.value)}>
              <option value="">Tous</option><option value="ENCAISSEMENT">Encaissements</option><option value="DECAISSEMENT">Décaissements</option></select></div>
          <div className="field"><label htmlFor="p2">Mode</label>
            <select id="p2" value={f.methodId} onChange={(e) => set('methodId', e.target.value)}>
              <option value="">Tous</option>{methods.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
          <div className="field"><label htmlFor="p3">Statut</label>
            <select id="p3" value={f.status} onChange={(e) => set('status', e.target.value)}>
              <option value="">Tous</option><option value="VALIDE">Valide</option><option value="ANNULE">Annulé</option></select></div>
          <div className="field"><label htmlFor="p4">Du</label><input id="p4" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></div>
          <div className="field"><label htmlFor="p5">Au</label><input id="p5" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></div>
        </div>
        <Loader loading={loading && !data} error={error}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Référence</th><th>Date</th><th>Type</th><th>Document</th><th>Tiers</th><th>Mode</th>
                <th className="num">Montant</th><th>Statut</th><th /></tr></thead>
              <tbody>
                {data?.content.length === 0 && <tr><td colSpan={9} className="empty">Aucun paiement</td></tr>}
                {data?.content.map((p) => (
                  <tr key={p.id}>
                    <td>{p.reference}</td><td>{dateTime(p.paymentDate)}</td><td><Badge value={p.direction} /></td>
                    <td>{p.saleId ? <Link to={`/sales/${p.saleId}`}>{p.saleReference}</Link>
                      : p.purchaseId ? <Link to={`/purchases/${p.purchaseId}`}>{p.purchaseReference}</Link> : '—'}</td>
                    <td>{p.customerName || p.supplierName || '—'}</td>
                    <td>{p.paymentMethodName}{p.transactionRef && <div className="muted">{p.transactionRef}</div>}</td>
                    <td className="num">{money(p.amount)}</td>
                    <td><Badge value={p.status} />{p.cancelReason && <div className="muted">{p.cancelReason}</div>}</td>
                    <td className="actions">
                      {can('FACTURE_IMPRIMER') && <button className="btn btn-secondary btn-sm" onClick={() => setReceipt(p.id)}>🖨 Reçu</button>}{' '}
                      {isAdmin && p.status === 'VALIDE' && !p.notes?.startsWith('Remboursement') && (
                        <button className="btn btn-secondary btn-sm" onClick={() => setCancelling(p)}>Annuler</button>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data} onChange={(p) => set('page', p)} />
        </Loader>
        <p className="muted">Modes de paiement : {methods.data?.map((m) => `${m.name} (${label(m.type)})`).join(', ')}.
          {isAdmin && <> Configuration dans <Link to="/settings">Paramètres</Link>.</>}</p>
      </div>
      {cancelling && <ReasonDialog title={`Annuler le paiement ${cancelling.reference}`} danger
        message="Le solde du document associé sera recalculé. L'opération est historisée."
        onClose={() => setCancelling(null)} onConfirm={cancel} />}
      {receipt && <PrintTicketModal paymentId={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}
