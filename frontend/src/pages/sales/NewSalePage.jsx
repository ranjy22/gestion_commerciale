import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { productsApi, salesApi } from '../../services/endpoints';
import { money, qty } from '../../utils/format';
import CustomerPicker from '../../components/CustomerPicker';
import Badge from '../../components/Badge';

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Prise de commande par le vendeur : catalogue, panier, quantités, total.
 * La commande est ensuite transmise à la caisse ; le vendeur ne confirme aucun paiement.
 * Les montants affichés sont indicatifs : le backend recalcule tout (RG08).
 */
export default function NewSalePage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const search = useDebounce(term, 250);
  const products = useAsync(() => productsApi.search({ search, size: 24 }), [search]);

  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState(null);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // commande en cours de modification

  useEffect(() => {
    if (!id) { setEditing(null); return; }
    salesApi.get(id).then((d) => {
      setEditing(d.sale);
      setCustomer(d.sale.customerId ? { id: d.sale.customerId, name: d.sale.customerName } : null);
      setGlobalDiscount(Number(d.sale.discountAmount) || 0);
      setNotes(d.notes || '');
      setCart(d.items.map((i) => ({
        productId: i.productId, name: i.productName, sku: i.productSku, unit: i.unit,
        // la quantité déjà réservée par cette commande redevient disponible pour elle
        stock: null, catalogPrice: Number(i.unitPrice), unitPrice: Number(i.unitPrice),
        quantity: Number(i.quantity), discount: Number(i.discountAmount),
      })));
    }).catch((e) => toast(errorMessage(e), 'error'));
  }, [id, toast]);

  const lines = cart.map((l) => ({ ...l, total: Math.max(0, round2(l.quantity * l.unitPrice - (l.discount || 0))) }));
  const subtotal = round2(lines.reduce((s, l) => s + l.total, 0));
  const total = Math.max(0, round2(subtotal - (Number(globalDiscount) || 0)));

  const add = (p) => {
    const available = Number(p.availableQuantity);
    if (available <= 0) return toast(`« ${p.name} » n'est plus disponible`, 'error');
    setCart((c) => {
      const existing = c.find((l) => l.productId === p.id);
      if (existing) {
        if (existing.stock != null && existing.quantity + 1 > existing.stock) {
          toast(`Disponible : ${qty(available)} ${p.unit}`, 'error');
          return c;
        }
        return c.map((l) => (l.productId === p.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...c, { productId: p.id, name: p.name, sku: p.sku, unit: p.unit, stock: available,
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

  const update = (pid, k, v) => setCart((c) => c.map((l) => (l.productId === pid ? { ...l, [k]: v } : l)));

  const save = async (submit) => {
    setBusy(true);
    const body = {
      customerId: customer?.id || null,
      items: cart.map((l) => ({
        productId: l.productId, quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice) !== l.catalogPrice ? Number(l.unitPrice) : null,
        discountAmount: Number(l.discount) || null,
      })),
      discountAmount: Number(globalDiscount) || null,
      notes,
      submit,
    };
    try {
      const d = editing ? await salesApi.update(editing.id, body) : await salesApi.create(body);
      toast(submit ? `Commande ${d.sale.reference} transmise à la caisse` : `Brouillon ${d.sale.reference} enregistré`);
      if (editing) {
        navigate(`/sales/${d.sale.id}`);
      } else {
        setCart([]); setCustomer(null); setGlobalDiscount(0); setNotes('');
        products.reload();
      }
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally { setBusy(false); }
  };

  const valid = cart.length > 0 && cart.every((l) => Number(l.quantity) > 0) && !busy;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{editing ? `Modifier la commande ${editing.reference}` : 'Nouvelle commande'}</h1>
          {editing && <Badge value={editing.status} />}
        </div>
        <Link className="btn btn-secondary" to="/sales">Mes commandes</Link>
      </div>
      <div className="pos">
        <div className="card">
          <div className="field mb">
            <label htmlFor="pos-search">Produit — rechercher ou scanner un code-barres (Entrée pour ajouter)</label>
            <input id="pos-search" type="search" autoFocus value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={scan}
              placeholder="Nom, référence, code-barres…" />
          </div>
          <div className="product-grid">
            {products.data?.content.map((p) => (
              <button key={p.id} className="product-tile" disabled={Number(p.availableQuantity) <= 0} onClick={() => add(p)}>
                <div className="name">{p.name}</div>
                <div className="price">{money(p.salePrice)}</div>
                <div className="stock">
                  {Number(p.availableQuantity) <= 0 ? '⛔ Indisponible' : `Disponible : ${qty(p.availableQuantity)} ${p.unit}`}
                  {Number(p.reservedQuantity) > 0 && <div>({qty(p.reservedQuantity)} réservé)</div>}
                </div>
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
                    <td className="num"><input className="qty-input" type="number" min="0.001" step="any" max={l.stock ?? undefined}
                      aria-label={`Quantité ${l.name}`} value={l.quantity}
                      onChange={(e) => update(l.productId, 'quantity', e.target.value === '' ? '' : Number(e.target.value))} />
                      <div className="muted">{l.unit}</div></td>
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
            <h3>Client (facultatif)</h3>
            <CustomerPicker value={customer} onChange={setCustomer} />
          </div>

          <div className="mt">
            <div className="totals-row"><span>Sous-total</span><span>{money(subtotal)}</span></div>
            {can('VENTE_REMISE') && (
              <div className="totals-row"><label htmlFor="gd">Remise globale</label>
                <input id="gd" className="price-input" type="number" min="0" value={globalDiscount} onChange={(e) => setGlobalDiscount(e.target.value)} /></div>
            )}
            <div className="totals-row muted"><span>Montant total</span></div>
            <div className="cart-total">{money(total)}</div>
          </div>
          <div className="field mt"><label htmlFor="nt">Note pour la caisse</label>
            <input id="nt" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>

          <div className="flex mt">
            <button className="btn btn-secondary" disabled={!valid} onClick={() => save(false)}>Enregistrer le brouillon</button>
            <span className="spacer" />
            <button className="btn btn-success btn-lg" disabled={!valid} onClick={() => save(true)}>
              {busy ? 'Envoi…' : `Transmettre à la caisse (${money(total)})`}
            </button>
          </div>
          <p className="muted">Une fois transmise, la commande apparaît dans la caisse et les quantités sont réservées.
            Le paiement est confirmé à la caisse par l'administrateur.</p>
        </div>
      </div>
    </>
  );
}
