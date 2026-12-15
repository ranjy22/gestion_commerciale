import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
  const navigate = useNavigate();
  const { isAdmin, canCashDesk, user } = useAuth();
  const toast = useToast();
  const { data: d, loading, error, reload } = useAsync(() => salesApi.get(id), [id]);
  const [dialog, setDialog] = useState(null);
  const [ticket, setTicket] = useState(null);

  const act = (fn, msg) => async (reason) => {
    try { await fn(reason); toast(msg); setDialog(null); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };
  const submit = async () => {
    try { await salesApi.submit(id); toast('Commande transmise à la caisse'); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <Loader loading={loading && !d} error={error}>
      {d && (() => {
        const s = d.sale;
        const own = s.sellerId === user.id;
        const isDraft = s.status === 'BROUILLON';
        const isWaiting = s.status === 'EN_ATTENTE';
        const atCashDesk = s.status === 'EN_ATTENTE' || s.status === 'EN_COURS_PAIEMENT';
        const isPaid = s.status === 'PAYEE';
        // Modifiable par son vendeur tant que la caisse ne l'a pas prise en charge
        const canEdit = (own || isAdmin) && (isDraft || isWaiting);
        const canCancel = (isDraft || isWaiting) ? (own || isAdmin || canCashDesk) : (s.status === 'EN_COURS_PAIEMENT' && canCashDesk);
        const canRefund = isPaid && isAdmin;
        const canPrint = canCashDesk;
        return (
          <>
            <div className="page-header">
              <div>
                <h1>Commande {s.reference} <Badge value={s.status} /></h1>
                <div className="muted">
                  Vendeur : {s.sellerName}
                  {s.submittedAt && <> · transmise le {dateTime(s.submittedAt)}</>}
                  {s.cashierName && <> · Encaissée par : {s.cashierName}</>}
                  {s.paidAt && <> · payée le {dateTime(s.paidAt)}</>}
                </div>
              </div>
              <div className="actions">
                <Link className="btn btn-secondary" to="/sales">← Retour</Link>
                {canEdit && <Link className="btn btn-secondary" to={`/sales/${s.id}/edit`}>Modifier</Link>}
                {isDraft && (own || isAdmin) && <button className="btn" onClick={submit}>Transmettre à la caisse</button>}
                {atCashDesk && canCashDesk && (
                  <button className="btn btn-success" onClick={() => navigate(`/caisse?order=${s.id}`)}>Ouvrir en caisse</button>
                )}
                {canPrint && d.invoices.map((inv) => (
                  <button key={inv.id} className="btn btn-secondary" onClick={() => setTicket(inv.id)}>
                    🖨 {inv.type === 'AVOIR' ? 'Avoir' : 'Ticket'} {inv.number}
                  </button>
                ))}
                {isPaid && Number(s.balance) > 0 && canCashDesk && (
                  <button className="btn btn-success" onClick={() => setDialog('pay')}>Encaisser le solde</button>
                )}
                {canCancel && <button className="btn btn-danger" onClick={() => setDialog('cancel')}>Annuler la commande</button>}
                {canRefund && <button className="btn btn-danger" onClick={() => setDialog('refund')}>Rembourser</button>}
                {isPaid && !canRefund && own && !s.cancelRequested && (
                  <button className="btn btn-secondary" onClick={() => setDialog('request')}>Demander l'annulation</button>
                )}
                {isAdmin && s.cancelRequested && isPaid && (
                  <button className="btn btn-secondary" onClick={() => setDialog('reject')}>Refuser la demande</button>
                )}
              </div>
            </div>

            {isDraft && <div className="alert alert-info">Brouillon : la commande n'est pas encore visible par la caisse.</div>}
            {isWaiting && (
              <div className="alert alert-warn">
                En attente à la caisse.{' '}
                {s.stockReserved ? <>Stock réservé jusqu'au {dateTime(s.reservationExpiresAt)}.</>
                  : <>La réservation du stock a expiré : la disponibilité sera revérifiée à l'encaissement.</>}
              </div>
            )}
            {s.status === 'EN_COURS_PAIEMENT' && (
              <div className="alert alert-info">En cours d'encaissement par {s.cashierName} : la commande ne peut plus être modifiée.</div>
            )}
            {s.cancelRequested && isPaid && (
              <div className="alert alert-warn">⚠ Annulation demandée par {d.cancelRequestedBy} le {dateTime(d.cancelRequestedAt)} : « {d.cancelRequestReason} »</div>
            )}
            {s.status === 'ANNULEE' && (
              <div className="alert alert-error">Commande annulée le {dateTime(d.cancelledAt)} par {d.cancelledBy} : « {d.cancelReason} ».</div>
            )}
            {s.status === 'REMBOURSEE' && (
              <div className="alert alert-error">Vente remboursée le {dateTime(d.cancelledAt)} par {d.cancelledBy} : « {d.cancelReason} ». Stock réintégré, avoir émis.</div>
            )}

            <div className="grid grid-4 mb">
              <div className="stat"><div className="stat-label">Montant total</div><div className="stat-value">{money(s.totalAmount)}</div></div>
              <div className="stat"><div className="stat-label">Payé</div><div className="stat-value">{money(s.amountPaid)}</div></div>
              <div className="stat"><div className="stat-label">Reste à payer</div><div className="stat-value">{money(isPaid ? s.balance : 0)}</div></div>
              <div className="stat"><div className="stat-label">Paiement</div><div className="stat-value" style={{ fontSize: 16 }}>
                {isPaid || s.status === 'REMBOURSEE' ? <Badge value={s.paymentStatus} /> : <span className="muted">Non encaissée</span>}</div></div>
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
                      <td className="num">{qty(i.soldQuantity ?? i.quantity)} {i.soldUnit || i.unit}
                        {i.soldUnit && i.soldUnit !== i.unit && <div className="muted">= {qty(i.quantity)} {i.unit}</div>}</td>
                      <td className="num">{money(i.unitPrice)}</td>
                      <td className="num">{Number(i.discountAmount) > 0 ? `-${money(i.discountAmount)}` : '-'}</td>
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

            {(isPaid || s.status === 'REMBOURSEE') && (
              <div className="card">
                <h2>Paiements</h2>
                {d.payments.length === 0 ? <div className="empty">Aucun paiement</div> : (
                  <table>
                    <thead><tr><th>Reçu</th><th>Date</th><th>Type</th><th>Mode</th><th>Encaissé par</th><th className="num">Montant</th><th>Statut</th><th /></tr></thead>
                    <tbody>
                      {d.payments.map((p) => (
                        <tr key={p.id}>
                          <td>{p.reference}</td><td>{dateTime(p.paymentDate)}</td><td><Badge value={p.direction} /></td>
                          <td>{p.paymentMethodName}{p.transactionRef && <div className="muted">{p.transactionRef}</div>}</td>
                          <td>{p.createdByName}</td>
                          <td className="num">{money(p.amount)}</td><td><Badge value={p.status} /></td>
                          <td className="actions">{canPrint && (
                            <button className="btn btn-secondary btn-sm" onClick={() => setTicket({ paymentId: p.id })}>🖨 Reçu</button>)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {d.amountTendered && <p className="muted">Montant reçu : {money(d.amountTendered)} · Monnaie rendue : {money(d.changeDue)}</p>}
              </div>
            )}

            {dialog === 'cancel' && <ReasonDialog title="Annuler la commande" danger confirmLabel="Annuler la commande"
              message="La commande n'est pas payée : le stock réservé sera libéré. L'annulation est historisée."
              onClose={() => setDialog(null)} onConfirm={act((r) => salesApi.cancel(id, r), 'Commande annulée')} />}
            {dialog === 'refund' && <ReasonDialog title="Rembourser la vente" danger confirmLabel="Rembourser"
              message="Le stock sera réintégré, les encaissements remboursés et un avoir sera émis. La vente est conservée (statut Remboursée)."
              onClose={() => setDialog(null)} onConfirm={act((r) => salesApi.refund(id, r), 'Vente remboursée')} />}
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
