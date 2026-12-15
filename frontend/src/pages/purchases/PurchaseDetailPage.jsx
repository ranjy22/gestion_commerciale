import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { purchasesApi } from '../../services/endpoints';
import { date, dateTime, money, qty } from '../../utils/format';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';
import Modal from '../../components/Modal';
import ReasonDialog from '../../components/ReasonDialog';
import PrintTicketModal from '../../components/PrintTicketModal';
import PaymentDialog from '../payments/PaymentDialog';

export default function PurchaseDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data: d, loading, error, reload } = useAsync(() => purchasesApi.get(id), [id]);
  const [dialog, setDialog] = useState(null);
  const [receipt, setReceipt] = useState(null);

  const run = async (fn, msg) => {
    try { await fn(); toast(msg); setDialog(null); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <Loader loading={loading && !d} error={error}>
      {d && (() => {
        const p = d.purchase;
        const editable = ['BROUILLON', 'EN_ATTENTE_VALIDATION'].includes(p.status);
        const receivable = ['COMMANDE', 'PARTIELLEMENT_RECEPTIONNE'].includes(p.status);
        const payable = ['COMMANDE', 'PARTIELLEMENT_RECEPTIONNE', 'RECEPTIONNE'].includes(p.status) && Number(p.balance) > 0;
        return (
          <>
            <div className="page-header">
              <div><h1>Achat {p.reference}</h1><div className="muted">{p.supplierName} · commandé le {date(p.orderDate)} · <Badge value={p.status} /></div></div>
              <div className="actions">
                <Link className="btn btn-secondary" to="/purchases">← Retour</Link>
                {editable && <Link className="btn btn-secondary" to={`/purchases/${id}/edit`}>Modifier</Link>}
                {p.status === 'BROUILLON' && <button className="btn btn-secondary" onClick={() => run(() => purchasesApi.submit(id), 'Commande soumise')}>Soumettre</button>}
                {editable && <button className="btn" onClick={() => run(() => purchasesApi.validate(id), 'Commande validée')}>Valider la commande</button>}
                {receivable && <button className="btn btn-success" onClick={() => setDialog('receive')}>Réceptionner</button>}
                {payable && <button className="btn" onClick={() => setDialog('pay')}>Payer le fournisseur</button>}
                {p.status !== 'ANNULE' && p.status !== 'RECEPTIONNE' && p.status !== 'PARTIELLEMENT_RECEPTIONNE' && (
                  <button className="btn btn-danger" onClick={() => setDialog('cancel')}>Annuler</button>)}
              </div>
            </div>
            {p.status === 'ANNULE' && <div className="alert alert-error">Annulé le {dateTime(d.cancelledAt)} par {d.cancelledBy} : « {d.cancelReason} »</div>}
            <div className="grid grid-3 mb">
              <div className="stat"><div className="stat-label">Total</div><div className="stat-value">{money(p.totalAmount)}</div></div>
              <div className="stat"><div className="stat-label">Payé</div><div className="stat-value">{money(p.amountPaid)}</div></div>
              <div className="stat"><div className="stat-label">Reste dû</div><div className="stat-value">{money(p.balance)}</div></div>
            </div>
            <div className="card">
              <h2>Lignes de commande</h2>
              <table>
                <thead><tr><th>Produit</th><th className="num">Commandé</th><th className="num">Reçu</th><th className="num">Reste</th><th className="num">Prix unitaire</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {d.items.map((i) => (
                    <tr key={i.id}>
                      <td>{i.productName} <span className="muted">{i.productSku}</span></td>
                      <td className="num">{qty(i.quantityOrdered)} {i.unit}
                        {Number(i.packagingFactor) !== 1 && <div className="muted">= {qty(Number(i.quantityOrdered) * Number(i.packagingFactor))} {i.baseUnit}</div>}</td>
                      <td className="num">{qty(i.quantityReceived)}</td>
                      <td className="num">{qty(i.quantityRemaining)}</td>
                      <td className="num">{money(i.unitPrice)}</td>
                      <td className="num">{money(i.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.validatedBy && <p className="muted">Validé par {d.validatedBy} le {dateTime(d.validatedAt)}</p>}
              {d.notes && <p className="muted">Notes : {d.notes}</p>}
            </div>
            <div className="card">
              <h2>Paiements fournisseur</h2>
              {d.payments.length === 0 ? <div className="empty">Aucun paiement</div> : (
                <table>
                  <thead><tr><th>Référence</th><th>Date</th><th>Mode</th><th className="num">Montant</th><th>Statut</th><th /></tr></thead>
                  <tbody>{d.payments.map((x) => (
                    <tr key={x.id}><td>{x.reference}</td><td>{dateTime(x.paymentDate)}</td><td>{x.paymentMethodName}</td>
                      <td className="num">{money(x.amount)}</td><td><Badge value={x.status} /></td>
                      <td className="actions"><button className="btn btn-secondary btn-sm" onClick={() => setReceipt(x.id)}>🖨 Reçu</button></td></tr>
                  ))}</tbody>
                </table>
              )}
            </div>
            {dialog === 'receive' && <ReceiveDialog items={d.items} onClose={() => setDialog(null)}
              onConfirm={(body) => run(() => purchasesApi.receive(id, body), 'Réception enregistrée, stock mis à jour')} />}
            {dialog === 'cancel' && <ReasonDialog title="Annuler l'achat" danger onClose={() => setDialog(null)}
              onConfirm={(r) => run(() => purchasesApi.cancel(id, r), 'Achat annulé')} />}
            {dialog === 'pay' && <PaymentDialog kind="purchase" target={p} onClose={() => setDialog(null)}
              onDone={() => { setDialog(null); reload(); }} />}
            {receipt && <PrintTicketModal paymentId={receipt} onClose={() => setReceipt(null)} />}
          </>
        );
      })()}
    </Loader>
  );
}

function ReceiveDialog({ items, onClose, onConfirm }) {
  const open = items.filter((i) => Number(i.quantityRemaining) > 0);
  const [q, setQ] = useState(Object.fromEntries(open.map((i) => [i.id, i.quantityRemaining])));
  const [notes, setNotes] = useState('');
  const lines = open.map((i) => ({ itemId: i.id, quantity: Number(q[i.id]) })).filter((l) => l.quantity > 0);
  return (
    <Modal title="Réception des marchandises" size="lg" onClose={onClose}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn btn-success" disabled={!lines.length} onClick={() => onConfirm({ lines, notes })}>Confirmer la réception</button></>}>
      <p>Saisissez les quantités effectivement reçues (réception partielle possible).</p>
      <table>
        <thead><tr><th>Produit</th><th className="num">Reste à recevoir</th><th className="num">Quantité reçue</th></tr></thead>
        <tbody>{open.map((i) => (
          <tr key={i.id}><td>{i.productName}</td><td className="num">{qty(i.quantityRemaining)} {i.unit}</td>
            <td className="num"><input className="qty-input" type="number" min="0" max={i.quantityRemaining} step="any" aria-label={`Reçu ${i.productName}`}
              value={q[i.id]} onChange={(e) => setQ({ ...q, [i.id]: e.target.value })} /></td></tr>
        ))}</tbody>
      </table>
      <div className="field mt"><label htmlFor="rn">Note (bon de livraison…)</label><input id="rn" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
    </Modal>
  );
}
