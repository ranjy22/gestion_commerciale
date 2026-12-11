import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { paymentsApi, productsApi, salesApi } from '../../services/endpoints';
import { money, qty } from '../../utils/format';
import CustomerPicker from '../../components/CustomerPicker';
import PrintTicketModal from '../../components/PrintTicketModal';

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Caisse : recherche/scan des produits, panier, client, remises autorisées, paiement total
 * ou partiel. Les montants affichés sont indicatifs : le backend recalcule tout (RG08).
 */
export default function NewSalePage() {
  const { can } = useAuth();
  const toast = useToast();
  const [term, setTerm] = useState('');
  const search = useDebounce(term, 250);
  const products = useAsync(() => productsApi.search({ search, size: 24 }), [search]);
  const methods = useAsync(() => paymentsApi.methods(true), []);

  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState(null);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [payments, setPayments] = useState([]);
  const [tendered, setTendered] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null);

  const lines = cart.map((l) => ({ ...l, total: Math.max(0, round2(l.quantity * l.unitPrice - (l.discount || 0))) }));
  const subtotal = round2(lines.reduce((s, l) => s + l.total, 0));
  const total = Math.max(0, round2(subtotal - (Number(globalDiscount) || 0)));
  const paid = round2(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0));
  const balance = round2(total - paid);
  const cashMethodIds = useMemo(() => (methods.data || []).filter((m) => m.type === 'ESPECES').map((m) => m.id), [methods.data]);
  const change = tendered !== '' ? round2(Number(tendered) - paid) : null;

  // Par défaut : un paiement en espèces du montant total
  useEffect(() => {
    if (!can('CAISSE_ENCAISSER')) return;
    if (methods.data?.length && payments.length === 0 && total > 0) {
      setPayments([{ paymentMethodId: methods.data[0].id, amount: total, transactionRef: '' }]);
    } else if (payments.length === 1 && !payments[0].touched) {
      setPayments([{ ...payments[0], amount: total }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, methods.data]);

  const add = (p) => {
    if (Number(p.quantity) <= 0) return toast(`« ${p.name} » est en rupture de stock`, 'error');
    setCart((c) => {
      const existing = c.find((l) => l.productId === p.id);
      if (existing) {
        if (existing.quantity + 1 > Number(p.quantity)) { toast(`Stock disponible : ${qty(p.quantity)} ${p.unit}`, 'error'); return c; }
        return c.map((l) => (l.productId === p.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...c, { productId: p.id, name: p.name, sku: p.sku, unit: p.unit, stock: Number(p.quantity),
        catalogPrice: Number(p.salePrice), unitPrice: Number(p.salePrice), quantity: 1, discount: 0 }];
    });
  };

  const scan = async (e) => {
    if (e.key !== 'Enter' || !term.trim()) return;
    try {
      add(await productsApi.byCode(term.trim()));
      setTerm('');
    } catch {
      if (products.data?.content.length === 1) { add(products.data.content[0]); setTerm(''); }
    }
  };

  const update = (id, k, v) => setCart((c) => c.map((l) => (l.productId === id ? { ...l, [k]: v } : l)));
  const setPay = (i, k, v) => setPayments((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: v, touched: true } : p)));

  const reset = () => {
    setCart([]); setCustomer(null); setGlobalDiscount(0); setPayments([]); setTendered(''); setNotes('');
  };

  const validate = async () => {
    setBusy(true);
    try {
      const sale = await salesApi.create({
        customerId: customer?.id || null,
        items: cart.map((l) => ({
          productId: l.productId, quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice) !== l.catalogPrice ? Number(l.unitPrice) : null,
          discountAmount: Number(l.discount) || null,
        })),
        discountAmount: Number(globalDiscount) || null,
        payments: payments.filter((p) => Number(p.amount) > 0)
          .map(({ paymentMethodId, amount, transactionRef }) => ({ paymentMethodId: Number(paymentMethodId), amount: Number(amount), transactionRef })),
        amountTendered: tendered !== '' ? Number(tendered) : null,
        notes,
      });
      toast(`Vente ${sale.sale.reference} enregistrée`);
      reset();
      products.reload();
      if (can('FACTURE_IMPRIMER') && sale.invoices[0]) setTicket(sale.invoices[0].id);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally { setBusy(false); }
  };

  const canValidate = cart.length > 0 && !busy && balance >= 0 && (balance === 0 || can('VENTE_CREDIT'));

  return (
    <>
      <div className="page-header"><h1>Nouvelle vente</h1></div>
      <div className="pos">
        <div className="card">
          <div className="field mb">
            <label htmlFor="pos-search">Produit — rechercher ou scanner un code-barres (Entrée pour ajouter)</label>
            <input id="pos-search" type="search" autoFocus value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={scan}
              placeholder="Nom, référence, code-barres…" />
          </div>
          <div className="product-grid">
            {products.data?.content.map((p) => (
              <button key={p.id} className="product-tile" disabled={Number(p.quantity) <= 0} onClick={() => add(p)}>
                <div className="name">{p.name}</div>
                <div className="price">{money(p.salePrice)}</div>
                <div className="stock">{Number(p.quantity) <= 0 ? '⛔ Rupture' : `Stock : ${qty(p.quantity)} ${p.unit}`}</div>
              </button>
            ))}
            {products.data?.content.length === 0 && <div className="empty">Aucun produit trouvé</div>}
          </div>
        </div>

        <div className="card">
          <h2>Panier</h2>
          {cart.length === 0 ? <div className="empty">Ajoutez des produits au panier</div> : (
            <table>
              <thead><tr><th>Produit</th><th className="num">Qté</th><th className="num">P.U.</th>
                {can('VENTE_REMISE') && <th className="num">Remise</th>}<th className="num">Total</th><th /></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.productId}>
                    <td>{l.name}<div className="muted">{l.sku}</div></td>
                    <td className="num"><input className="qty-input" type="number" min="0.001" step="any" max={l.stock}
                      aria-label={`Quantité ${l.name}`} value={l.quantity}
                      onChange={(e) => update(l.productId, 'quantity', e.target.value === '' ? '' : Number(e.target.value))} /></td>
                    <td className="num">{can('VENTE_MODIFIER_PRIX')
                      ? <input className="price-input" type="number" min="0" aria-label={`Prix ${l.name}`} value={l.unitPrice}
                        onChange={(e) => update(l.productId, 'unitPrice', e.target.value)} />
                      : money(l.unitPrice)}</td>
                    {can('VENTE_REMISE') && (
                      <td className="num"><input className="price-input" type="number" min="0" aria-label={`Remise ${l.name}`}
                        value={l.discount} onChange={(e) => update(l.productId, 'discount', e.target.value)} /></td>
                    )}
                    <td className="num">{money(l.total)}</td>
                    <td><button className="btn btn-link danger" aria-label="Retirer"
                      onClick={() => setCart((c) => c.filter((x) => x.productId !== l.productId))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="mt">
            <h3>Client</h3>
            <CustomerPicker value={customer} onChange={setCustomer} />
          </div>

          <div className="mt">
            <div className="totals-row"><span>Sous-total</span><span>{money(subtotal)}</span></div>
            {can('VENTE_REMISE') && (
              <div className="totals-row"><label htmlFor="gd">Remise globale</label>
                <input id="gd" className="price-input" type="number" min="0" value={globalDiscount} onChange={(e) => setGlobalDiscount(e.target.value)} /></div>
            )}
            <div className="cart-total">{money(total)}</div>
          </div>

          <div className="mt">
            <h3>Paiement</h3>
            {!can('CAISSE_ENCAISSER') && <div className="alert alert-warn">Vous n'êtes pas autorisé à encaisser.</div>}
            {payments.map((p, i) => (
              <div className="flex mb" key={i}>
                <select aria-label="Mode de paiement" value={p.paymentMethodId} onChange={(e) => setPay(i, 'paymentMethodId', e.target.value)}>
                  {methods.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <input className="price-input" type="number" min="0" aria-label="Montant" value={p.amount} onChange={(e) => setPay(i, 'amount', e.target.value)} />
                {!cashMethodIds.includes(Number(p.paymentMethodId)) && (
                  <input placeholder="Réf. transaction" aria-label="Référence de transaction" value={p.transactionRef}
                    onChange={(e) => setPay(i, 'transactionRef', e.target.value)} />
                )}
                {payments.length > 1 && <button className="btn btn-link danger" onClick={() => setPayments((ps) => ps.filter((_, j) => j !== i))}>✕</button>}
              </div>
            ))}
            {can('CAISSE_ENCAISSER') && <button className="btn btn-link" onClick={() => setPayments((ps) => [...ps, { paymentMethodId: methods.data?.[0]?.id, amount: Math.max(0, balance), transactionRef: '', touched: true }])}>
              ＋ Paiement fractionné (autre mode)
            </button>}
            <div className="field mt"><label htmlFor="tend">Montant remis par le client (espèces)</label>
              <input id="tend" type="number" min="0" value={tendered} onChange={(e) => setTendered(e.target.value)} /></div>
            {change != null && change >= 0 && <div className="totals-row strong"><span>Monnaie à rendre</span><span>{money(change)}</span></div>}
            {balance > 0 && (
              <div className={`alert mt ${can('VENTE_CREDIT') ? 'alert-warn' : 'alert-error'}`}>
                Reste à payer : <strong>{money(balance)}</strong>
                {can('VENTE_CREDIT') ? (customer ? ' (vente à crédit)' : ' — sélectionnez un client pour une vente à crédit')
                  : ' — vente à crédit non autorisée'}
              </div>
            )}
            {balance < 0 && <div className="alert alert-error mt">Le total des paiements dépasse le montant de la vente.</div>}
            <div className="field mt"><label htmlFor="nt">Note</label><input id="nt" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>

          <div className="flex mt">
            <button className="btn btn-secondary" onClick={reset} disabled={busy}>Vider</button>
            <span className="spacer" />
            <button className="btn btn-success btn-lg" disabled={!canValidate} onClick={validate}>
              {busy ? 'Enregistrement…' : `Valider la vente (${money(total)})`}
            </button>
          </div>
        </div>
      </div>
      {ticket && <PrintTicketModal invoiceId={ticket} autoPrint onClose={() => setTicket(null)} />}
    </>
  );
}
