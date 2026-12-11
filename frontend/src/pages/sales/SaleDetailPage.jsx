import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { salesApi } from '../../services/endpoints';
import { dateTime, money, qty } from '../../utils/format';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';
import ReasonDialog from '../../components/ReasonDialog';
import PrintTicketModal from '../../components/PrintTicketModal';
import PaymentDialog from '../payments/PaymentDialog';

export default function SaleDetailPage() {
  const { id } = useParams();
  const { isAdmin, can, user } = useAuth();
  const toast = useToast();
  const { data: d, loading, error, reload } = useAsync(() => salesApi.get(id), [id]);
  const [dialog, setDialog] = useState(null);
  const [ticket, setTicket] = useState(null);

  const act = (fn, msg) => async (reason) => {
    try { await fn(reason); toast(msg); setDialog(null); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <Loader loading={loading && !d} error={error}>
      {d && (() => {
        const s = d.sale;
        const active = s.status === 'VALIDEE';
        const own = s.sellerId === user.id;
        const canCancel = active && (isAdmin || (own && can('VENTE_ANNULER')));
        return (
          <>
            <div className="page-header">
              <div>
                <h1>Vente {s.reference}</h1>
                <div className="muted">{dateTime(s.saleDate)} · Vendeur : {s.sellerName}</div>
              </div>
              <div className="actions">
                <Link className="btn btn-secondary" to="/sales">← Retour</Link>
                {can('FACTURE_IMPRIMER') && d.invoices.map((inv) => (
                  <button key={inv.id} className="btn btn-secondary" onClick={() => setTicket(inv.id)}>
                    🖨 {inv.type === 'AVOIR' ? 'Avoir' : 'Facture'} {inv.number}
                  </button>
                ))}
                {active && Number(s.balance) > 0 && can('CAISSE_ENCAISSER') && (isAdmin || own) && (
                  <button className="btn btn-success" onClick={() => setDialog('pay')}>Encaisser le solde</button>
                )}
                {canCancel && <button className="btn btn-danger" onClick={() => setDialog('cancel')}>Annuler la vente</button>}
                {active && !canCancel && own && !s.cancelRequested && (
                  <button className="btn btn-secondary" onClick={() => setDialog('request')}>Demander l'annulation</button>
                )}
                {isAdmin && s.cancelRequested && active && (
                  <button className="btn btn-secondary" onClick={() => setDialog('reject')}>Refuser la demande</button>
                )}
              </div>
            </div>

            {s.cancelRequested && active && (
              <div className="alert alert-warn">⚠ Annulation demandée par {d.cancelRequestedBy} le {dateTime(d.cancelRequestedAt)} : « {d.cancelRequestReason} »</div>
            )}
            {!active && (
              <div className="alert alert-error">Vente annulée le {dateTime(d.cancelledAt)} par {d.cancelledBy} : « {d.cancelReason} ». Le stock a été réintégré et les encaissements remboursés (avoir émis).</div>
            )}

            <div className="grid grid-4 mb">
              <div className="stat"><div className="stat-label">Total</div><div className="stat-value">{money(s.totalAmount)}</div></div>
              <div className="stat"><div className="stat-label">Payé</div><div className="stat-value">{money(s.amountPaid)}</div></div>
              <div className="stat"><div className="stat-label">Reste à payer</div><div className="stat-value">{money(active ? s.balance : 0)}</div></div>
              <div className="stat"><div className="stat-label">Statut</div><div className="stat-value" style={{ fontSize: 16 }}>
                <Badge value={s.status} /> {active && <Badge value={s.paymentStatus} />}</div></div>
            </div>

            <div className="card">
              <h2>Articles</h2>
              <p>Client : {s.customerName || <span className="muted">Client comptant</span>}</p>
              <table>
                <thead><tr><th>Produit</th><th className="num">Quantité</th><th className="num">Prix unitaire</th><th className="num">Remise</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {d.items.map((i) => (
                    <tr key={i.id}>
                      <td>{i.productName} <span className="muted">{i.productSku}</span></td>
                      <td className="num">{qty(i.quantity)} {i.unit}</td>
                      <td className="num">{money(i.unitPrice)}</td>
                      <td className="num">{Number(i.discountAmount) > 0 ? `-${money(i.discountAmount)}` : '—'}</td>
                      <td className="num">{money(i.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={4} className="num">Sous-total</td><td className="num">{money(s.subtotal)}</td></tr>
                  {Number(s.discountAmount) > 0 && <tr><td colSpan={4} className="num">Remise globale</td><td className="num">-{money(s.discountAmount)}</td></tr>}
                  <tr><td colSpan={4} className="num strong">Total</td><td className="num strong">{money(s.totalAmount)}</td></tr>
                </tfoot>
              </table>
              {d.notes && <p className="muted">Note : {d.notes}</p>}
            </div>

            <div className="card">
              <h2>Paiements</h2>
              {d.payments.length === 0 ? <div className="empty">Aucun paiement</div> : (
                <table>
                  <thead><tr><th>Reçu</th><th>Date</th><th>Type</th><th>Mode</th><th>Réf.</th><th className="num">Montant</th><th>Statut</th><th /></tr></thead>
                  <tbody>
                    {d.payments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.reference}</td><td>{dateTime(p.paymentDate)}</td><td><Badge value={p.direction} /></td>
                        <td>{p.paymentMethodName}</td><td>{p.transactionRef}</td>
                        <td className="num">{money(p.amount)}</td><td><Badge value={p.status} /></td>
                        <td className="actions">{can('FACTURE_IMPRIMER') && (
                          <button className="btn btn-secondary btn-sm" onClick={() => setTicket({ paymentId: p.id })}>🖨 Reçu</button>)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {d.amountTendered && <p className="muted">Montant remis : {money(d.amountTendered)} · Monnaie rendue : {money(d.changeDue)}</p>}
            </div>

            {dialog === 'cancel' && <ReasonDialog title="Annuler la vente" danger confirmLabel="Annuler la vente"
              message="Le stock sera réintégré, les encaissements remboursés et un avoir sera émis. Cette opération est historisée."
              onClose={() => setDialog(null)} onConfirm={act((r) => salesApi.cancel(id, r), 'Vente annulée')} />}
            {dialog === 'request' && <ReasonDialog title="Demander l'annulation" confirmLabel="Envoyer la demande"
              message="La demande sera transmise à l'administrateur."
              onClose={() => setDialog(null)} onConfirm={act((r) => salesApi.requestCancel(id, r), 'Demande envoyée')} />}
            {dialog === 'reject' && <ReasonDialog title="Refuser la demande d'annulation" confirmLabel="Refuser"
              onClose={() => setDialog(null)} onConfirm={act((r) => salesApi.rejectCancel(id, r), 'Demande refusée')} />}
            {dialog === 'pay' && <PaymentDialog kind="sale" target={s} onClose={() => setDialog(null)}
              onDone={(p) => { setDialog(null); reload(); setTicket({ paymentId: p.id }); }} />}
            {ticket && (typeof ticket === 'object'
              ? <PrintTicketModal paymentId={ticket.paymentId} onClose={() => setTicket(null)} />
              : <PrintTicketModal invoiceId={ticket} onClose={() => setTicket(null)} />)}
          </>
        );
      })()}
    </Loader>
  );
}
