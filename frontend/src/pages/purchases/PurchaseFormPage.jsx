import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { productsApi, purchasesApi, suppliersApi } from '../../services/endpoints';
import { money, qty, today } from '../../utils/format';

export default function PurchaseFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const suppliers = useAsync(() => suppliersApi.search({ active: true, size: 200 }), []);
  const [form, setForm] = useState({ supplierId: '', orderDate: today(), expectedDate: '', notes: '' });
  const [items, setItems] = useState([]);
  const [term, setTerm] = useState('');
  const q = useDebounce(term);
  const [found, setFound] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    purchasesApi.get(id).then((d) => {
      setForm({ supplierId: d.purchase.supplierId, orderDate: d.purchase.orderDate, expectedDate: d.purchase.expectedDate || '', notes: d.notes || '' });
      setItems(d.items.map((i) => ({ productId: i.productId, name: i.productName, sku: i.productSku,
        baseUnit: i.baseUnit, packagingId: i.packagingId || null, factor: Number(i.packagingFactor) || 1,
        cost: null, packagings: [], quantity: i.quantityOrdered, unitPrice: i.unitPrice })));
      // conditionnements et coût actuel des produits, pour pouvoir changer l'unité d'achat
      Promise.all(d.items.map((i) => productsApi.get(i.productId).catch(() => null))).then((list) => {
        const byId = Object.fromEntries(list.filter(Boolean).map((p) => [p.id, p]));
        setItems((its) => its.map((i) => ({ ...i, packagings: byId[i.productId]?.packagings || [],
          cost: Number(byId[i.productId]?.purchasePrice ?? 0) })));
      });
    });
  }, [id]);

  useEffect(() => {
    if (!q.trim()) { setFound([]); return; }
    productsApi.search({ search: q, size: 8 }).then((r) => setFound(r.content));
  }, [q]);

  /** Achat en gros : par défaut dans le plus grand conditionnement actif (le carton), sinon à l'unité. */
  const add = (p) => {
    if (!items.some((i) => i.productId === p.id)) {
      const packs = (p.packagings || []).filter((pk) => pk.active);
      const pk = packs[packs.length - 1];
      const cost = Number(p.purchasePrice);
      setItems([...items, { productId: p.id, name: p.name, sku: p.sku, baseUnit: p.unit, cost, packagings: p.packagings || [],
        packagingId: pk?.id || null, factor: pk ? Number(pk.factor) : 1, quantity: 1,
        unitPrice: Math.round(cost * (pk ? Number(pk.factor) : 1) * 100) / 100 }]);
    }
    setTerm('');
    setFound([]);
  };
  const upd = (pid, k, v) => setItems(items.map((i) => (i.productId === pid ? { ...i, [k]: v } : i)));

  /** Change l'unité d'achat : le prix proposé devient coût unitaire × nombre d'unités du conditionnement. */
  const changeUnit = (item, value) => {
    const pk = value ? item.packagings.find((x) => String(x.id) === value) : null;
    const factor = pk ? Number(pk.factor) : 1;
    const perBase = item.cost != null ? item.cost : Number(item.unitPrice || 0) / (item.factor || 1);
    setItems(items.map((i) => (i.productId === item.productId
      ? { ...i, packagingId: pk?.id || null, factor, unitPrice: Math.round(perBase * factor * 100) / 100 } : i)));
  };
  const total = items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unitPrice || 0), 0);

  const save = async (andSubmit) => {
    setBusy(true);
    const body = { ...form, supplierId: Number(form.supplierId), expectedDate: form.expectedDate || null,
      items: items.map((i) => ({ productId: i.productId, packagingId: i.packagingId || null,
        quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) })) };
    try {
      const d = id ? await purchasesApi.update(id, body) : await purchasesApi.create(body);
      if (andSubmit && d.purchase.status === 'BROUILLON') await purchasesApi.submit(d.purchase.id);
      toast('Commande enregistrée');
      navigate(`/purchases/${d.purchase.id}`);
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="page-header"><h1>{id ? 'Modifier la commande' : "Nouvelle commande d'achat"}</h1></div>
      <div className="card">
        <div className="form-grid">
          <div className="field"><label htmlFor="sup">Fournisseur *</label>
            <select id="sup" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
              <option value="">Choisir</option>
              {suppliers.data?.content.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></div>
          <div className="field"><label htmlFor="od">Date de commande</label>
            <input id="od" type="date" value={form.orderDate} onChange={(e) => setForm({ ...form, orderDate: e.target.value })} /></div>
          <div className="field"><label htmlFor="ed">Livraison prévue</label>
            <input id="ed" type="date" value={form.expectedDate} onChange={(e) => setForm({ ...form, expectedDate: e.target.value })} /></div>
          <div className="field"><label htmlFor="nt">Notes</label>
            <input id="nt" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>
      </div>
      <div className="card">
        <h2>Produits commandés</h2>
        <div style={{ position: 'relative' }} className="mb">
          <input type="search" aria-label="Ajouter un produit" placeholder="Ajouter un produit (nom, référence)…" value={term} onChange={(e) => setTerm(e.target.value)} />
          {found.length > 0 && (
            <div className="card" style={{ position: 'absolute', zIndex: 10, left: 0, right: 0, padding: 4 }}>
              {found.map((p) => (
                <button key={p.id} className="btn btn-secondary" style={{ width: '100%', justifyContent: 'flex-start', border: 'none' }} onClick={() => add(p)}>
                  {p.name} <span className="muted">{p.sku} · coût {money(p.purchasePrice)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <table>
          <thead><tr><th>Produit</th><th>Unité d'achat</th><th className="num">Quantité</th><th className="num">Prix d'achat par unité d'achat</th><th className="num">Total</th><th /></tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={6} className="empty">Aucun produit</td></tr>}
            {items.map((i) => {
              const packs = i.packagings.filter((pk) => pk.active || pk.id === i.packagingId);
              const current = i.packagings.find((pk) => pk.id === i.packagingId);
              return (
                <tr key={i.productId}>
                  <td>{i.name} <span className="muted">{i.sku}</span></td>
                  <td>
                    {packs.length > 0 ? (
                      <select aria-label={`Unité d'achat ${i.name}`} value={i.packagingId || ''} onChange={(e) => changeUnit(i, e.target.value)}>
                        <option value="">{i.baseUnit}</option>
                        {packs.map((pk) => <option key={pk.id} value={pk.id}>{pk.label}</option>)}
                      </select>
                    ) : (current?.label || i.baseUnit)}
                    {i.factor !== 1 && <div className="muted">= {qty(Number(i.quantity || 0) * i.factor)} {i.baseUnit} en stock
                      · {money(Number(i.unitPrice || 0) / i.factor)} / {i.baseUnit}</div>}
                  </td>
                  <td className="num"><input className="qty-input" type="number" min="0.001" step="any" aria-label="Quantité" value={i.quantity} onChange={(e) => upd(i.productId, 'quantity', e.target.value)} /></td>
                  <td className="num"><input className="price-input" type="number" min="0" aria-label="Prix unitaire" value={i.unitPrice} onChange={(e) => upd(i.productId, 'unitPrice', e.target.value)} /></td>
                  <td className="num">{money(Number(i.quantity) * Number(i.unitPrice))}</td>
                  <td><button className="btn btn-link danger" aria-label="Retirer" onClick={() => setItems(items.filter((x) => x.productId !== i.productId))}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={4} className="num strong">Total</td><td className="num strong">{money(total)}</td><td /></tr></tfoot>
        </table>
        <div className="flex mt">
          <button className="btn btn-secondary" onClick={() => navigate(-1)}>Annuler</button>
          <span className="spacer" />
          <button className="btn btn-secondary" disabled={busy || !form.supplierId || !items.length} onClick={() => save(false)}>Enregistrer le brouillon</button>
          <button className="btn" disabled={busy || !form.supplierId || !items.length} onClick={() => save(true)}>Enregistrer et soumettre</button>
        </div>
        <p className="muted">Le stock n'augmente qu'à la réception effective des marchandises.</p>
      </div>
    </>
  );
}
