import { money, qty, dateTime, label } from '../utils/format';

/**
 * Rendu d'un ticket de caisse pour imprimante thermique (58 ou 80 mm).
 * kind = 'invoice' (facture / avoir) ou 'receipt' (reçu de paiement).
 */
export default function Ticket({ data, kind = 'invoice' }) {
  const c = data.company || {};
  const width = c.ticketWidthMm === 58 ? 'w58' : 'w80';
  const sym = c.currencySymbol || 'Ar';
  const m = (v) => money(v, sym);

  return (
    <div className={`ticket ${width}`}>
      <div className="t-center">
        <div className="t-big">{c.name}</div>
        {c.address && <div>{c.address}</div>}
        {c.phone && <div>Tél : {c.phone}</div>}
        {c.email && <div>{c.email}</div>}
        {(c.nif || c.stat) && <div className="t-small">{c.nif && `NIF : ${c.nif}`} {c.stat && `STAT : ${c.stat}`}</div>}
        {c.rcs && <div className="t-small">RCS : {c.rcs}</div>}
        {c.ticketHeader && <div className="t-small">{c.ticketHeader}</div>}
      </div>
      <div className="t-sep" />
      {kind === 'invoice' ? <InvoiceBody d={data} m={m} /> : <ReceiptBody d={data} m={m} />}
      <div className="t-sep" />
      <div className="t-center t-small">{c.ticketFooter}</div>
      <div className="t-center t-small">Imprimé le {dateTime(new Date())}</div>
    </div>
  );
}

function InvoiceBody({ d, m }) {
  const isCreditNote = d.type === 'AVOIR';
  const cashedIn = d.payments.filter((p) => p.direction === 'ENCAISSEMENT').reduce((s, p) => s + Number(p.amount), 0);
  // Montant donné par le client : saisi à la caisse ; à défaut (ancienne vente), le montant encaissé
  const given = d.amountTendered != null ? Number(d.amountTendered) : cashedIn;
  const change = d.changeDue != null ? Number(d.changeDue) : Math.max(0, given - cashedIn);
  return (
    <>
      <div className="t-center t-bold">{isCreditNote ? 'AVOIR' : 'FACTURE'} N° {d.invoiceNumber}</div>
      {d.duplicate && <div className="t-dup">DUPLICATA</div>}
      {d.status === 'ANNULEE' && <div className="t-dup">FACTURE ANNULÉE</div>}
      {isCreditNote && d.originalInvoiceNumber && <div className="t-center">Réf. facture : {d.originalInvoiceNumber}</div>}
      <div className="t-row"><span>Date</span><span>{dateTime(d.issueDate)}</span></div>
      <div className="t-row"><span>Commande</span><span>{d.saleReference}</span></div>
      <div className="t-row"><span>Vendeur</span><span>{d.sellerName}</span></div>
      {d.cashierName && <div className="t-row"><span>Caissier</span><span>{d.cashierName}</span></div>}
      {d.customerName && <div className="t-row"><span>Client</span><span>{d.customerName}</span></div>}
      {d.customerPhone && <div className="t-row"><span>Tél. client</span><span>{d.customerPhone}</span></div>}
      {d.customerNif && <div className="t-row"><span>NIF client</span><span>{d.customerNif}</span></div>}
      <div className="t-sep" />
      {d.lines.map((l, i) => (
        <div key={i} style={{ marginBottom: 3 }}>
          <div className="t-item-name">{l.name}</div>
          <div className="t-row">
            <span>{qty(l.quantity)} {l.unit} x {m(l.unitPrice)}</span>
            <span>{m(Number(l.lineTotal) + Number(l.discountAmount))}</span>
          </div>
          {Number(l.discountAmount) > 0 && (
            <div className="t-row t-small"><span>  Remise</span><span>-{m(l.discountAmount)}</span></div>
          )}
        </div>
      ))}
      <div className="t-sep" />
      <div className="t-row"><span>Sous-total</span><span>{m(d.subtotal)}</span></div>
      {Number(d.lineDiscounts) > 0 && <div className="t-row"><span>Remises lignes</span><span>-{m(d.lineDiscounts)}</span></div>}
      {Number(d.globalDiscount) > 0 && <div className="t-row"><span>Remise globale</span><span>-{m(d.globalDiscount)}</span></div>}
      <div className="t-sep" />
      <div className="t-row t-big"><span>MONTANT TOTAL</span><span>{m(d.totalAmount)}</span></div>
      <div className="t-sep" />
      {isCreditNote ? (
        d.payments.filter((p) => p.direction === 'DECAISSEMENT').map((p) => (
          <div key={p.reference} className="t-row"><span>Remboursé ({p.method})</span><span>{m(p.amount)}</span></div>
        ))
      ) : (
        <>
          {d.payments.filter((p) => p.direction === 'ENCAISSEMENT').map((p) => (
            <div key={p.reference} className="t-row t-small"><span>Mode : {p.method}{p.transactionRef ? ` (${p.transactionRef})` : ''}</span><span>{m(p.amount)}</span></div>
          ))}
          {/* Toujours affichés : montant donné par le client et monnaie rendue */}
          <div className="t-row t-bold"><span>MONTANT DONNÉ</span><span>{m(given)}</span></div>
          <div className="t-row t-big"><span>MONNAIE RENDUE</span><span>{m(change)}</span></div>
          {d.status !== 'ANNULEE' && Number(d.balance) > 0 && (
            <>
              <div className="t-sep" />
              <div className="t-row t-bold"><span>RESTE À PAYER (crédit)</span><span>{m(d.balance)}</span></div>
            </>
          )}
        </>
      )}
      {isCreditNote && d.cancelReason && <div className="t-small">Motif : {d.cancelReason}</div>}
    </>
  );
}

function ReceiptBody({ d, m }) {
  const p = d.payment;
  return (
    <>
      <div className="t-center t-bold">REÇU DE PAIEMENT</div>
      <div className="t-center">N° {p.reference}</div>
      {p.status === 'ANNULE' && <div className="t-dup">PAIEMENT ANNULÉ</div>}
      <div className="t-sep" />
      <div className="t-row"><span>Date</span><span>{dateTime(p.paymentDate)}</span></div>
      <div className="t-row"><span>Type</span><span>{label(p.direction)}</span></div>
      {d.documentReference && <div className="t-row"><span>Document</span><span>{d.documentReference}</span></div>}
      {p.customerName && <div className="t-row"><span>Client</span><span>{p.customerName}</span></div>}
      {p.supplierName && <div className="t-row"><span>Fournisseur</span><span>{p.supplierName}</span></div>}
      <div className="t-row"><span>Mode</span><span>{p.paymentMethodName}</span></div>
      {p.transactionRef && <div className="t-row"><span>Réf. transaction</span><span>{p.transactionRef}</span></div>}
      <div className="t-row"><span>Opérateur</span><span>{p.createdByName}</span></div>
      <div className="t-sep" />
      <div className="t-row t-big"><span>MONTANT</span><span>{m(p.amount)}</span></div>
      {d.documentTotal != null && (
        <>
          <div className="t-sep" />
          <div className="t-row"><span>Total document</span><span>{m(d.documentTotal)}</span></div>
          <div className="t-row"><span>Total réglé</span><span>{m(d.totalPaid)}</span></div>
          <div className="t-row t-bold"><span>Solde restant</span><span>{m(d.balance)}</span></div>
        </>
      )}
    </>
  );
}
