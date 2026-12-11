import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { categoriesApi, productsApi, salesApi } from '../../services/endpoints';
import { money, qty } from '../../utils/format';
import CustomerPicker from '../../components/CustomerPicker';
import Badge from '../../components/Badge';

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Prise de commande (interface principale du vendeur) : recherche et filtre par catégorie,
 * panier avec boutons + / −, récapitulatif, puis « Enregistrer la commande » qui génère la
 * référence et transmet la commande à la file d'attente de la caisse.
 * Les montants affichés sont indicatifs : le serveur recalcule tout.
 */
export default function NewSalePage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const search = useDebounce(term, 250);
  const categories = useAsync(() => categoriesApi.list({ active: true }), []);
  const products = useAsync(() => productsApi.search({ search, categoryId, size: 30 }), [search, categoryId]);

  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState(null);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // commande en cours de modification
  const [lastOrder, setLastOrder] = useState(null); // confirmation de la dernière commande enregistrée

  useEffect(() => {
    if (!id) { setEditing(null); return; }
    salesApi.get(id).then((d) => {
      setEditing(d.sale);
      setCustomer(d.sale.customerId ? { id: d.sale.customerId, name: d.sale.customerName } : null);
      setGlobalDiscount(Number(d.sale.discountAmount) || 0);
      setNotes(d.notes || '');
      setCart(d.items.map((i) => ({
        productId: i.productId, name: i.productName, sku: i.productSku, unit: i.unit,
        stock: null, // la quantité déjà réservée par cette commande lui reste acquise
        catalogPrice: Number(i.unitPrice), unitPrice: Number(i.unitPrice),
        quantity: Number(i.quantity), discount: Number(i.discountAmount),
      })));
    }).catch((e) => toast(errorMessage(e), 'error'));
  }, [id, toast]);

  const locked = editing && !['BROUILLON', 'EN_ATTENTE'].includes(editing.status);
  const lines = cart.map((l) => ({ ...l, total: Math.max(0, round2((Number(l.quantity) || 0) * l.unitPrice - (Number(l.discount) || 0))) }));
  const subtotal = round2(lines.reduce((s, l) => s + l.total, 0));
  const total = Math.max(0, round2(subtotal - (Number(globalDiscount) || 0)));
  const itemsCount = cart.length;

  const add = (p) => {
    const available = Number(p.availableQuantity);
    if (available <= 0) return toast(`« ${p.name} » n'est pas disponible`, 'error');
    setLastOrder(null);
    setCart((c) => {
      const existing = c.find((l) => l.productId === p.id);
      if (existing) {
        if (existing.stock != null && Number(existing.quantity) + 1 > existing.stock) {
          toast(`Disponible : ${qty(available)} ${p.unit}`, 'error');
          return c;
        }
        return c.map((l) => (l.productId === p.id ? { ...l, quantity: Number(l.quantity) + 1 } : l));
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

  /** Boutons + / − : pas de 1, sans descendre sous 1 ni dépasser la disponibilité. */
  const step = (l, delta) => {
    const next = round2((Number(l.quantity) || 0) + delta);
    if (next < 1) return;
    if (delta > 0 && l.stock != null && next > l.stock) {
      toast(`Disponible : ${qty(l.stock)} ${l.unit}`, 'error');
      return;
    }
    update(l.productId, 'quantity', next);
  };

  const remove = (pid) => setCart((c) => c.filter((x) => x.productId !== pid));

  const reset = () => { setCart([]); setCustomer(null); setGlobalDiscount(0); setNotes(''); };

  const save = async () => {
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
      submit: true, // enregistrement = transmission automatique à la caisse
    };
    try {
      const d = editing ? await salesApi.update(editing.id, body) : await salesApi.create(body);
      if (editing) {
        toast(`Commande ${d.sale.reference} modifiée et renvoyée à la caisse`);
        navigate(`/sales/${d.sale.id}`);
      } else {
        setLastOrder(d.sale);
        reset();
        products.reload();
      }
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally { setBusy(false); }
  };

  const valid = cart.length > 0 && cart.every((l) => Number(l.quantity) > 0) && !busy && !locked;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{editing ? `Modifier la commande ${editing.reference}` : 'Nouvelle commande'}</h1>
          {editing && <Badge value={editing.status} />}
        </div>
        <Link className="btn btn-secondary" to="/sales">Mes commandes</Link>
      </div>

      {lastOrder && (
        <div className="order-confirm" role="status">
          <span className="order-confirm-icon" aria-hidden>✓</span>
          <div>
            <div className="strong">Commande {lastOrder.reference} enregistrée et transmise à la caisse</div>
            <div>Montant total : <strong>{money(lastOrder.totalAmount)}</strong> — le client peut se présenter à la caisse.</div>
          </div>
          <span className="spacer" />
          <Link className="btn btn-secondary btn-sm" to={`/sales/${lastOrder.id}`}>Voir la commande</Link>
        </div>
      )}
      {locked && <div className="alert alert-error">Cette commande est prise en charge par la caisse ou terminée : elle ne peut plus être modifiée.</div>}

      <div className="pos">
        {/* A. Recherche de produits */}
        <div className="card">
          <div className="filters" style={{ marginBottom: 12 }}>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="pos-search">Rechercher un produit (nom ou référence) — Entrée pour ajouter</label>
              <input id="pos-search" type="search" autoFocus value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={scan}
                placeholder="Nom, référence, code-barres…" />
            </div>
            <div className="field">
              <label htmlFor="pos-cat">Catégorie</label>
              <select id="pos-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Toutes</option>
                {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="product-grid">
            {products.data?.content.map((p) => {
              const available = Number(p.availableQuantity);
              const inCart = cart.find((l) => l.productId === p.id);
              return (
                <button key={p.id} className={`product-tile ${inCart ? 'in-cart' : ''}`} disabled={available <= 0 || locked} onClick={() => add(p)}>
                  <div className="name">{p.name}</div>
                  <div className="muted">{p.sku}</div>
                  <div className="price">{money(p.salePrice)} <span className="muted">/ {p.unit}</span></div>
                  <div className={`stock ${available <= 0 ? 'danger' : ''}`}>
                    {available <= 0 ? '⛔ Indisponible' : `✓ Disponible : ${qty(available)} ${p.unit}`}
                  </div>
                  {inCart && <div className="in-cart-badge">Dans la commande : {qty(inCart.quantity)}</div>}
                </button>
              );
            })}
            {products.data?.content.length === 0 && <div className="empty">Aucun produit trouvé</div>}
          </div>
        </div>

        {/* B + C. Sélection et récapitulatif */}
        <div className="card">
          <h2>Commande {itemsCount > 0 && <span className="muted">({itemsCount} article{itemsCount > 1 ? 's' : ''})</span>}</h2>
          {cart.length === 0 ? <div className="empty">Touchez un produit pour l'ajouter à la commande</div> : (
            <table>
              <thead><tr><th>Produit</th><th className="num">Quantité</th><th className="num">P.U.</th>
                {can('VENTE_REMISE') && <th className="num">Remise</th>}<th className="num">Sous-total</th><th /></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.productId}>
                    <td>{l.name}<div className="muted">{l.unit}</div></td>
                    <td className="num">
                      <div className="qty-stepper">
                        <button type="button" aria-label={`Diminuer ${l.name}`} disabled={locked || Number(l.quantity) <= 1} onClick={() => step(l, -1)}>−</button>
                        <input type="number" min="0.001" step="any" max={l.stock ?? undefined} aria-label={`Quantité ${l.name}`}
                          value={l.quantity} disabled={locked}
                          onChange={(e) => update(l.productId, 'quantity', e.target.value === '' ? '' : Number(e.target.value))} />
                        <button type="button" aria-label={`Augmenter ${l.name}`} disabled={locked} onClick={() => step(l, 1)}>+</button>
                      </div>
                    </td>
                    <td className="num">{can('VENTE_MODIFIER_PRIX')
                      ? <input className="price-input" type="number" min="0" aria-label={`Prix ${l.name}`} value={l.unitPrice}
                        onChange={(e) => update(l.productId, 'unitPrice', e.target.value)} />
                      : money(l.unitPrice)}</td>
                    {can('VENTE_REMISE') && (
                      <td className="num"><input className="price-input" type="number" min="0" aria-label={`Remise ${l.name}`}
                        value={l.discount} onChange={(e) => update(l.productId, 'discount', e.target.value)} /></td>
                    )}
                    <td className="num strong">{money(l.total)}</td>
                    <td><button className="btn btn-link danger" aria-label={`Supprimer ${l.name}`} title="Supprimer l'article"
                      disabled={locked} onClick={() => remove(l.productId)}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="mt">
            <div className="totals-row"><span>Sous-total</span><span>{money(subtotal)}</span></div>
            {can('VENTE_REMISE') && (
              <div className="totals-row"><label htmlFor="gd">Remise</label>
                <input id="gd" className="price-input" type="number" min="0" value={globalDiscount} onChange={(e) => setGlobalDiscount(e.target.value)} /></div>
            )}
            <div className="totals-row strong"><span>MONTANT TOTAL</span></div>
            <div className="cart-total">{money(total)}</div>
          </div>

          <details className="mt">
            <summary className="muted">Client et note (facultatif)</summary>
            <div className="mt"><CustomerPicker value={customer} onChange={setCustomer} /></div>
            <div className="field mt"><label htmlFor="nt">Note pour la caisse</label>
              <input id="nt" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </details>

          {/* D. Validation */}
          <div className="flex mt">
            {cart.length > 0 && !editing && <button className="btn btn-secondary" disabled={busy} onClick={reset}>Vider</button>}
            <span className="spacer" />
            <button className="btn btn-success btn-lg" disabled={!valid} onClick={save}>
              {busy ? 'Enregistrement…' : editing ? 'Enregistrer les modifications' : 'Enregistrer la commande'}
            </button>
          </div>
          <p className="muted">La référence est générée automatiquement et la commande part dans la file d'attente de la caisse.
            Vous pouvez la modifier tant que la caisse ne l'a pas prise en charge.</p>
        </div>
      </div>
    </>
  );
}
