import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { errorMessage } from '../../services/api';
import { paymentsApi, salesApi } from '../../services/endpoints';
import { dateTime, money, qty } from '../../utils/format';
import Badge from '../../components/Badge';
import CustomerPicker from '../../components/CustomerPicker';
import ReasonDialog from '../../components/ReasonDialog';
import PrintTicketModal from '../../components/PrintTicketModal';

const REFRESH_MS = 5000;
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Interface caisse (tenue par l'administrateur) : file des commandes transmises par les vendeurs,
 * prise en charge (verrou anti double encaissement côté serveur, utile si plusieurs administrateurs
 * encaissent en même temps), encaissement et impression du ticket.
 */
/**
 * Qui appeler au comptoir : nom et téléphone du client en évidence.
 * Sans client (vente comptant anonyme), la caisse appelle la référence de la commande.
 */
function CallCustomer({ name, phone, reference, compact = false }) {
  return (
    <div className={`call-customer ${compact ? 'compact' : ''} ${name ? '' : 'anonymous'}`}>
      <span className="call-label">{compact ? '👤' : '📣 Client à appeler'}</span>
      {name ? (
        <>
          <strong className="call-name">{name}</strong>
          {phone && <span className="call-phone">☎ {phone}</span>}
        </>
      ) : (
        <span className="call-name">Client comptant : appeler la commande <strong>{reference}</strong></span>
      )}
    </div>
  );
}

export default function CashierPage() {
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [queue, setQueue] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [current, setCurrent] = useState(null); // détail de la commande ouverte
  const [ticket, setTicket] = useState(null);

  const refresh = useCallback(() => salesApi.queue()
    .then(setQueue).catch((e) => toast(errorMessage(e), 'error')).finally(() => setLoadingQueue(false)), [toast]);

  // Actualisation automatique : les nouvelles commandes apparaissent sans recharger la page
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const open = useCallback(async (order, force = false) => {
    try {
      const d = await salesApi.take(order.id, force);
      setCurrent(d);
      setParams({ order: String(order.id) });
      refresh();
    } catch (e) {
      toast(errorMessage(e), 'error');
      refresh();
    }
  }, [refresh, setParams, toast]);

  // Ouverture directe depuis le détail d'une commande (/caisse?order=12)
  useEffect(() => {
    const id = params.get('order');
    if (id && !current) open({ id: Number(id) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => { setCurrent(null); setParams({}); refresh(); };

  const waiting = queue.filter((o) => o.status === 'EN_ATTENTE');
  const inProgress = queue.filter((o) => o.status === 'EN_COURS_PAIEMENT');

  return (
    <>
      <div className="page-header">
        <h1>Caisse</h1>
        <div className="flex muted">
          <span>{waiting.length} en attente · {inProgress.length} en cours d'encaissement</span>
          <button className="btn btn-secondary btn-sm" onClick={refresh}>↻ Actualiser</button>
        </div>
      </div>
      <div className="pos">
        <div className="card">
          <h2>Commandes à encaisser</h2>
          {loadingQueue && <div className="empty">Chargement…</div>}
          {!loadingQueue && queue.length === 0 && <div className="empty">Aucune commande en attente</div>}
          <div className="queue">
            {queue.map((o) => {
              const mine = o.cashierId === user.id;
              const lockedByOther = o.status === 'EN_COURS_PAIEMENT' && !mine;
              const selected = current?.sale.id === o.id;
              return (
                <div key={o.id} className={`queue-item ${selected ? 'selected' : ''} ${lockedByOther ? 'locked' : ''}`}>
                  <div className="flex">
                    <strong>{o.reference}</strong>
                    <Badge value={o.status} />
                    {o.status === 'EN_ATTENTE' && !o.stockReserved && <Badge kind="warn" text="⚠ Réservation expirée" />}
                    <span className="spacer" />
                    <strong className="queue-total">{money(o.totalAmount)}</strong>
                  </div>
                  <CallCustomer name={o.customerName} phone={o.customerPhone} reference={o.reference} compact />
                  <div className="muted">
                    Vendeur : {o.sellerName} · {dateTime(o.submittedAt)} · {o.itemsCount} article(s)
                  </div>
                  {lockedByOther && <div className="muted">🔒 Pris en charge par {o.cashierName}</div>}
                  <div className="flex mt-sm">
                    <span className="spacer" />
                    {!lockedByOther && !selected && (
                      <button className="btn btn-sm" onClick={() => open(o)}>{mine ? 'Reprendre' : 'Prendre en charge'}</button>
                    )}
                    {lockedByOther && isAdmin && (
                      <button className="btn btn-secondary btn-sm" title="La commande est bloquée chez un autre administrateur"
                        onClick={() => open(o, true)}>Reprendre la commande</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card">
          {current
            ? <Checkout key={current.sale.id} detail={current} onDone={(d) => {
              const invoice = d.invoices.find((i) => i.type === 'FACTURE');
              close();
              if (invoice) setTicket(invoice.id);
            }} onClose={close} />
            : <div className="empty">Sélectionnez une commande dans la file pour l'encaisser.</div>}
        </div>
      </div>
      {ticket && <PrintTicketModal invoiceId={ticket} autoPrint onClose={() => setTicket(null)} />}
    </>
  );
}

function Checkout({ detail, onDone, onClose }) {
  const toast = useToast();
  const s = detail.sale;
  const total = Number(s.totalAmount);
  const [methods, setMethods] = useState([]);
  const [methodId, setMethodId] = useState(null);
  const [amount, setAmount] = useState(total);
  const [received, setReceived] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [customer, setCustomer] = useState(s.customerId ? { id: s.customerId, name: s.customerName, phone: s.customerPhone } : null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    paymentsApi.methods(true).then((m) => { setMethods(m); setMethodId(m[0]?.id ?? null); });
  }, []);

  const method = useMemo(() => methods.find((m) => m.id === methodId), [methods, methodId]);
  const isCash = method?.type === 'ESPECES';
  const paid = Number(amount) || 0;
  const balance = round2(total - paid);
  const change = isCash && received !== '' ? round2(Number(received) - paid) : null;
  const credit = balance > 0;

  const confirm = async () => {
    setBusy(true);
    try {
      const d = await salesApi.checkout(s.id, {
        customerId: customer?.id || null,
        payments: paid > 0 ? [{ paymentMethodId: methodId, amount: paid, transactionRef: transactionRef || null }] : [],
        amountTendered: isCash && received !== '' ? Number(received) : null,
      });
      toast(`Paiement confirmé : ${d.sale.reference}`);
      onDone(d);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally { setBusy(false); }
  };

  const action = (fn, msg) => async (reason) => {
    try { await fn(reason); toast(msg); setDialog(null); onClose(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  const canConfirm = !busy && methodId && paid >= 0 && paid <= total
    && (!credit || customer)
    && (!isCash || received === '' || Number(received) >= paid);

  return (
    <>
      <div className="flex">
        <h2 style={{ margin: 0 }}>Commande {s.reference}</h2>
        <Badge value={s.status} />
      </div>
      <CallCustomer name={customer?.name} phone={customer?.phone} reference={s.reference} />
      <p className="muted">Vendeur : <strong>{s.sellerName}</strong> · transmise le {dateTime(s.submittedAt)}</p>
      {detail.notes && <div className="alert alert-info">Note du vendeur : {detail.notes}</div>}

      <table>
        <thead><tr><th>Produit</th><th className="num">Qté</th><th className="num">P.U.</th><th className="num">Total</th></tr></thead>
        <tbody>
          {detail.items.map((i) => (
            <tr key={i.id}>
              <td>{i.productName}</td>
              <td className="num">{qty(i.soldQuantity ?? i.quantity)} {i.soldUnit || i.unit}
                {i.soldUnit && i.soldUnit !== i.unit && <div className="muted">= {qty(i.quantity)} {i.unit}</div>}</td>
              <td className="num">{money(i.unitPrice)}</td>
              <td className="num">{money(i.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {Number(s.discountAmount) > 0 && <div className="totals-row mt"><span>Remise globale</span><span>-{money(s.discountAmount)}</span></div>}

      <div className="pay-box mt">
        <div className="muted">Montant à payer</div>
        <div className="cart-total">{money(total)}</div>
      </div>

      <h3 className="mt">Mode de paiement</h3>
      <div className="method-buttons" role="radiogroup" aria-label="Mode de paiement">
        {methods.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={m.id === methodId}
            className={`btn ${m.id === methodId ? '' : 'btn-secondary'}`} onClick={() => setMethodId(m.id)}>{m.name}</button>
        ))}
      </div>

      <div className="form-grid mt">
        {isCash ? (
          <div className="field"><label htmlFor="rcv">Montant donné par le client</label>
            <input id="rcv" type="number" min="0" autoFocus value={received} onChange={(e) => setReceived(e.target.value)} placeholder={String(total)} /></div>
        ) : (
          <div className="field"><label htmlFor="trx">Référence de la transaction</label>
            <input id="trx" value={transactionRef} onChange={(e) => setTransactionRef(e.target.value)} /></div>
        )}
        <div className="field"><label htmlFor="amt">Montant encaissé</label>
          <input id="amt" type="number" min="0" max={total} value={amount}
            onChange={(e) => setAmount(e.target.value)} />
          <small className="muted">Un montant inférieur au total crée une vente à crédit (client obligatoire).</small></div>
      </div>

      {change != null && (
        <div className={`pay-box mt ${change < 0 ? 'pay-box-bad' : 'pay-box-ok'}`}>
          <div className="muted">{change < 0 ? 'Montant donné insuffisant' : 'Monnaie à rendre'}</div>
          <div className="cart-total">{money(Math.abs(change))}</div>
        </div>
      )}

      {credit && (
        <div className="mt">
          <div className="alert alert-warn">Paiement partiel : reste {money(balance)} à payer (vente à crédit). Un client est obligatoire.</div>
          <CustomerPicker value={customer} onChange={setCustomer} />
        </div>
      )}

      <div className="flex mt" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-secondary" disabled={busy} onClick={() => salesApi.release(s.id).then(onClose).catch((e) => toast(errorMessage(e), 'error'))}>
          Remettre en attente
        </button>
        <button className="btn btn-secondary danger" disabled={busy} onClick={() => setDialog('cancel')}>Annuler la commande</button>
        <span className="spacer" />
        <button className="btn btn-success btn-lg" disabled={!canConfirm} onClick={confirm}>
          {busy ? 'Validation…' : 'Confirmer le paiement'}
        </button>
      </div>
      <p className="muted">Après confirmation, le ticket s'imprime. En cas de problème d'imprimante, le paiement reste
        enregistré : réimprimez le ticket depuis « Factures et tickets ».</p>

      {dialog === 'cancel' && <ReasonDialog title={`Annuler la commande ${s.reference}`} danger confirmLabel="Annuler la commande"
        message="Le stock réservé sera libéré. L'annulation est historisée."
        onClose={() => setDialog(null)} onConfirm={action((r) => salesApi.cancel(s.id, r), 'Commande annulée')} />}
    </>
  );
}
