import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { categoriesApi, productsApi, salesApi } from '../../services/endpoints';
import { money, qty, PAGE_SIZE } from '../../utils/format';
import CustomerPicker from '../../components/CustomerPicker';
import Badge from '../../components/Badge';
import Pagination from '../../components/Pagination';
import StockPacks from '../../components/StockPacks';
import PriceList from '../../components/PriceList';

const round2 = (n) => Math.round(n * 100) / 100;

/** Une ligne par produit et par unité vendue : le même produit peut être pris au détail et en carton. */
const lineKey = (productId, packagingId) => `${productId}:${packagingId || 0}`;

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
  const [productPage, setProductPage] = useState(0);
  useEffect(() => { setProductPage(0); }, [search, categoryId]);
  const products = useAsync(() => productsApi.search({ search, categoryId, page: productPage, size: PAGE_SIZE }),
    [search, categoryId, productPage]);
  // Affichage des produits en tuiles ou en liste, mémorisé sur ce poste
  const [view, setView] = useState(() => { try { return localStorage.getItem('pos-view') || 'grid'; } catch { return 'grid'; } });
  const chooseView = (v) => { setView(v); try { localStorage.setItem('pos-view', v); } catch { /* stockage indisponible */ } };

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
        key: lineKey(i.productId, i.packagingId), productId: i.productId, packagingId: i.packagingId || null,
        name: i.productName, sku: i.productSku, baseUnit: i.unit,
        unitLabel: i.soldUnit || i.unit, factor: Number(i.packagingFactor) || 1, packagings: [],
        stock: null, // la quantité déjà réservée par cette commande lui reste acquise
        catalogPrice: Number(i.unitPrice), unitPrice: Number(i.unitPrice),
        quantity: Number(i.soldQuantity ?? i.quantity), discount: Number(i.discountAmount),
      })));
      // conditionnements disponibles, pour pouvoir changer l'unité d'une ligne existante
      const ids = [...new Set(d.items.map((i) => i.productId))];
      Promise.all(ids.map((pid) => productsApi.get(pid).catch(() => null))).then((list) => {
        const byId = Object.fromEntries(list.filter(Boolean).map((p) => [p.id, p]));
        setCart((c) => c.map((l) => ({ ...l, packagings: byId[l.productId]?.packagings || [],
          retailPrice: Number(byId[l.productId]?.salePrice ?? l.unitPrice) })));
      });
    }).catch((e) => toast(errorMessage(e), 'error'));
  }, [id, toast]);

  const locked = editing && !['BROUILLON', 'EN_ATTENTE'].includes(editing.status);
  const lines = cart.map((l) => ({ ...l, total: Math.max(0, round2((Number(l.quantity) || 0) * l.unitPrice - (Number(l.discount) || 0))) }));
  const subtotal = round2(lines.reduce((s, l) => s + l.total, 0));
  const total = Math.max(0, round2(subtotal - (Number(globalDiscount) || 0)));
  const itemsCount = cart.length;

  /** Quantité du produit déjà dans la commande, en unités de base (pièces), hors une ligne donnée. */
  const baseInCart = (c, productId, exceptKey) => c
    .filter((l) => l.productId === productId && l.key !== exceptKey)
    .reduce((s, l) => s + (Number(l.quantity) || 0) * l.factor, 0);

  /** Vérifie qu'une ligne peut passer à `quantity` sans dépasser le stock disponible (en pièces). */
  const fits = (c, l, quantity) => {
    if (l.stock == null) return true;
    if (baseInCart(c, l.productId, l.key) + quantity * l.factor <= l.stock + 1e-9) return true;
    toast(`Disponible : ${qty(l.stock)} ${l.baseUnit} au total pour « ${l.name} »`, 'error');
    return false;
  };

  /** Ajoute le produit au détail (pièce) ou au conditionnement (carton…) indiqué. */
  const add = (p, packagingId = null) => {
    const available = Number(p.availableQuantity);
    if (available <= 0) return toast(`« ${p.name} » n'est pas disponible`, 'error');
    const pk = packagingId ? p.packagings?.find((x) => x.id === packagingId) : null;
    const key = lineKey(p.id, pk?.id);
    setLastOrder(null);
    setCart((c) => {
      const existing = c.find((l) => l.key === key);
      if (existing) {
        if (!fits(c, existing, Number(existing.quantity) + 1)) return c;
        return c.map((l) => (l.key === key ? { ...l, quantity: Number(l.quantity) + 1 } : l));
      }
      const price = Number(pk ? pk.salePrice : p.salePrice);
      const line = { key, productId: p.id, packagingId: pk?.id || null, name: p.name, sku: p.sku, baseUnit: p.unit,
        unitLabel: pk ? pk.label : p.unit, factor: pk ? Number(pk.factor) : 1, packagings: p.packagings || [],
        retailPrice: Number(p.salePrice), stock: available, catalogPrice: price, unitPrice: price, quantity: 1, discount: 0 };
      if (!fits(c, line, 1)) return c;
      return [...c, line];
    });
  };

  const scan = async (e) => {
    if (e.key !== 'Enter' || !term.trim()) return;
    try {
      const p = await productsApi.byCode(term.trim());
      add(p, p.scannedPackagingId); // code-barres d'un carton : le carton est ajouté
      setTerm('');
    } catch {
      if (products.data?.content.length === 1) { add(products.data.content[0]); setTerm(''); }
    }
  };

  const update = (key, k, v) => setCart((c) => c.map((l) => (l.key === key ? { ...l, [k]: v } : l)));

  /** Boutons + / − : pas de 1, sans descendre sous 1 ni dépasser la disponibilité. */
  const step = (l, delta) => {
    const next = round2((Number(l.quantity) || 0) + delta);
    if (next < 1) return;
    if (delta > 0 && !fits(cart, l, next)) return;
    update(l.key, 'quantity', next);
  };

  /** Passe une ligne du détail au gros (ou inversement) : le prix suit l'unité choisie. */
  const changeUnit = (l, value) => {
    const pk = value ? l.packagings.find((x) => String(x.id) === value) : null;
    const key = lineKey(l.productId, pk?.id);
    if (key === l.key) return;
    if (cart.some((x) => x.key === key)) {
      toast(`« ${l.name} » est déjà dans la commande en ${pk ? pk.label : l.baseUnit}`, 'error');
      return;
    }
    const price = Number(pk ? pk.salePrice : l.retailPrice);
    const next = { ...l, key, packagingId: pk?.id || null, unitLabel: pk ? pk.label : l.baseUnit,
      factor: pk ? Number(pk.factor) : 1, catalogPrice: price, unitPrice: price, discount: 0 };
    if (!fits(cart, next, Number(l.quantity) || 1)) return;
    setCart((c) => c.map((x) => (x.key === l.key ? next : x)));
  };

  const remove = (key) => setCart((c) => c.filter((x) => x.key !== key));

  const reset = () => { setCart([]); setCustomer(null); setGlobalDiscount(0); setNotes(''); };

  const save = async () => {
    setBusy(true);
    const body = {
      customerId: customer?.id || null,
      items: cart.map((l) => ({
        productId: l.productId, packagingId: l.packagingId || null, quantity: Number(l.quantity),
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
            <div>Montant total : <strong>{money(lastOrder.totalAmount)}</strong>. Le client peut se présenter à la caisse.</div>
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
              <label htmlFor="pos-search">Rechercher un produit (nom ou référence), Entrée pour ajouter</label>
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
            <div className="view-toggle" role="group" aria-label="Affichage des produits">
              <button type="button" className={view === 'grid' ? 'active' : ''} aria-pressed={view === 'grid'}
                onClick={() => chooseView('grid')} title="Afficher en tuiles">▦ Tuiles</button>
              <button type="button" className={view === 'list' ? 'active' : ''} aria-pressed={view === 'list'}
                onClick={() => chooseView('list')} title="Afficher en liste">☰ Liste</button>
            </div>
          </div>
          {view === 'list' ? (
            <div className="table-wrap">
              <table className="product-list">
                <thead><tr><th>Produit</th><th className="num">Prix</th><th className="num">Disponible</th><th>Ajouter</th></tr></thead>
                <tbody>
                  {products.data?.content.length === 0 && <tr><td colSpan={4} className="empty">Aucun produit trouvé</td></tr>}
                  {products.data?.content.map((p) => {
                    const available = Number(p.availableQuantity);
                    const inCart = cart.filter((l) => l.productId === p.id);
                    const disabled = available <= 0 || locked;
                    const packs = (p.packagings || []).filter((pk) => pk.active);
                    return (
                      <tr key={p.id} className={inCart.length ? 'in-cart-row' : ''}>
                        <td><strong>{p.name}</strong> <span className="muted">{p.sku}</span>
                          {inCart.length > 0 && <div className="in-cart-badge">Dans la commande : {inCart.map((l) => `${qty(l.quantity)} ${l.unitLabel}`).join(' + ')}</div>}</td>
                        <td className="num"><PriceList unit={p.unit} price={p.salePrice} packagings={packs} /></td>
                        <td className={`num ${available <= 0 ? 'danger' : ''}`}>{available <= 0 ? 'Indisponible' : `${qty(available)} ${p.unit}`}
                          {available > 0 && <StockPacks quantity={available} unit={p.unit} packagings={packs} />}</td>
                        <td className="list-actions">
                          <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={() => add(p)}
                            aria-label={`Ajouter 1 ${p.unit} de ${p.name}`}>＋ {p.unit}</button>
                          {packs.map((pk) => (
                            <button key={pk.id} type="button" className="btn btn-secondary btn-sm"
                              disabled={disabled || Number(pk.factor) > available} onClick={() => add(p, pk.id)}
                              aria-label={`Ajouter 1 ${pk.label} de ${p.name}`}>＋ {pk.label}</button>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
          <div className="product-grid">
            {products.data?.content.map((p) => {
              const available = Number(p.availableQuantity);
              const inCart = cart.filter((l) => l.productId === p.id);
              const disabled = available <= 0 || locked;
              // conditionnements vendables : actifs et pas plus grands que le stock disponible
              const packs = (p.packagings || []).filter((pk) => pk.active);
              return (
                <div key={p.id} className={`product-tile ${inCart.length ? 'in-cart' : ''} ${disabled ? 'is-disabled' : ''}`}>
                  <button type="button" className="tile-main" disabled={disabled} onClick={() => add(p)}
                    aria-label={`Ajouter 1 ${p.unit} de ${p.name}`}>
                    <div className="name">{p.name}</div>
                    <div className="muted">{p.sku}</div>
                    <div className="price"><PriceList unit={p.unit} price={p.salePrice} packagings={packs} /></div>
                    <div className={`stock ${available <= 0 ? 'danger' : ''}`}>
                      {available <= 0 ? '⛔ Indisponible' : `✓ Disponible : ${qty(available)} ${p.unit}`}
                    </div>
                    {available > 0 && <StockPacks quantity={available} unit={p.unit} packagings={packs} />}
                  </button>
                  {packs.map((pk) => (
                    <button key={pk.id} type="button" className="tile-pack"
                      disabled={disabled || Number(pk.factor) > available} onClick={() => add(p, pk.id)}
                      title={Number(pk.factor) > available ? `Stock insuffisant pour un ${pk.label}` : `Ajouter 1 ${pk.label}`}>
                      ＋ Ajouter 1 {pk.label}
                    </button>
                  ))}
                  {inCart.length > 0 && (
                    <div className="in-cart-badge">Dans la commande : {inCart.map((l) => `${qty(l.quantity)} ${l.unitLabel}`).join(' + ')}</div>
                  )}
                </div>
              );
            })}
            {products.data?.content.length === 0 && <div className="empty">Aucun produit trouvé</div>}
          </div>
          )}
          <Pagination page={products.data} onChange={setProductPage} />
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
                  <tr key={l.key}>
                    <td>{l.name}
                      {/* détail (pièce) ou gros (carton…) : le prix suit l'unité choisie */}
                      {l.packagings.some((pk) => pk.active || pk.id === l.packagingId) ? (
                        <select className="unit-select" aria-label={`Unité ${l.name}`} disabled={locked}
                          value={l.packagingId || ''} onChange={(e) => changeUnit(l, e.target.value)}>
                          <option value="">{l.baseUnit} (détail)</option>
                          {l.packagings.filter((pk) => pk.active || pk.id === l.packagingId).map((pk) => (
                            <option key={pk.id} value={pk.id}>{pk.label} (gros)</option>
                          ))}
                        </select>
                      ) : <div className="muted">{l.unitLabel}</div>}
                      {l.factor !== 1 && <div className="muted">= {qty((Number(l.quantity) || 0) * l.factor)} {l.baseUnit}</div>}
                    </td>
                    <td className="num">
                      <div className="qty-stepper">
                        <button type="button" aria-label={`Diminuer ${l.name}`} disabled={locked || Number(l.quantity) <= 1} onClick={() => step(l, -1)}>−</button>
                        <input type="number" min="0.001" step="any" aria-label={`Quantité ${l.name}`}
                          value={l.quantity} disabled={locked}
                          onChange={(e) => update(l.key, 'quantity', e.target.value === '' ? '' : Number(e.target.value))} />
                        <button type="button" aria-label={`Augmenter ${l.name}`} disabled={locked} onClick={() => step(l, 1)}>+</button>
                      </div>
                    </td>
                    <td className="num">{can('VENTE_MODIFIER_PRIX')
                      ? <input className="price-input" type="number" min="0" aria-label={`Prix ${l.name}`} value={l.unitPrice}
                        onChange={(e) => update(l.key, 'unitPrice', e.target.value)} />
                      : money(l.unitPrice)}</td>
                    {can('VENTE_REMISE') && (
                      <td className="num"><input className="price-input" type="number" min="0" aria-label={`Remise ${l.name}`}
                        value={l.discount} onChange={(e) => update(l.key, 'discount', e.target.value)} /></td>
                    )}
                    <td className="num strong">{money(l.total)}</td>
                    <td><button className="btn btn-link danger" aria-label={`Supprimer ${l.name}`} title="Supprimer l'article"
                      disabled={locked} onClick={() => remove(l.key)}>✕</button></td>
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
