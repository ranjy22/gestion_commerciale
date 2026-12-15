import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { productsApi, stockApi } from '../../services/endpoints';
import { dateTime, label, money, qty, LABELS, PAGE_SIZE } from '../../utils/format';
import Loader from '../../components/Loader';
import StockPacks from '../../components/StockPacks';
import Pagination from '../../components/Pagination';
import Badge from '../../components/Badge';

const TYPES = ['STOCK_INITIAL', 'ENTREE_ACHAT', 'SORTIE_VENTE', 'ANNULATION_VENTE', 'RETOUR_CLIENT', 'RETOUR_FOURNISSEUR',
  'AJUSTEMENT_ENTREE', 'AJUSTEMENT_SORTIE', 'INVENTAIRE'];

export default function StockPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'state';
  const tabs = [['state', 'État du stock'], ['movements', 'Mouvements'], ['adjust', 'Ajustement / retour'], ['inventory', 'Inventaire physique']];
  return (
    <>
      <div className="page-header"><h1>Stocks</h1></div>
      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setParams({ tab: k })}>{l}</button>
        ))}
      </div>
      {tab === 'state' && <StockState />}
      {tab === 'movements' && <Movements initialProductId={params.get('productId') || ''} />}
      {tab === 'adjust' && <Adjustment />}
      {tab === 'inventory' && <Inventory />}
    </>
  );
}

function StockState() {
  const val = useAsync(() => stockApi.valuation(), []);
  const alerts = useAsync(() => stockApi.alerts(), []);
  return (
    <>
      <Loader loading={val.loading} error={val.error}>
        {val.data && (
          <div className="grid grid-3 mb">
            <div className="stat"><div className="stat-label">Produits actifs</div><div className="stat-value">{val.data.productCount}</div></div>
            <div className="stat"><div className="stat-label">Valeur du stock (coût)</div><div className="stat-value">{money(val.data.costValue)}</div></div>
            <div className="stat"><div className="stat-label">Valeur du stock (prix de vente)</div><div className="stat-value">{money(val.data.saleValue)}</div></div>
          </div>
        )}
      </Loader>
      <div className="card">
        <h2>Alertes de stock faible</h2>
        <Loader loading={alerts.loading} error={alerts.error}>
          {alerts.data?.length === 0 ? <div className="empty">Aucun produit sous le seuil d'alerte</div> : (
            <table>
              <thead><tr><th>Produit</th><th>Catégorie</th><th className="num">Stock</th><th className="num">Seuil</th><th>État</th></tr></thead>
              <tbody>{alerts.data?.map((p) => (
                <tr key={p.id}><td>{p.name} <span className="muted">{p.sku}</span></td><td>{p.categoryName}</td>
                  <td className="num">{qty(p.quantity)} {p.unit}<StockPacks quantity={p.quantity} unit={p.unit} packagings={p.packagings} /></td>
                  <td className="num">{qty(p.minStock)}</td>
                  <td>{Number(p.quantity) <= 0 ? <Badge kind="bad" text="⛔ Rupture" /> : <Badge kind="warn" text="⚠ Stock faible" />}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Loader>
      </div>
    </>
  );
}

function Movements({ initialProductId }) {
  const [f, setF] = useState({ productId: initialProductId, type: '', from: '', to: '', page: 0 });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, page: k === 'page' ? v : 0 }));
  const { data, loading, error } = useAsync(() => stockApi.movements({ ...f, size: PAGE_SIZE }), [f.productId, f.type, f.from, f.to, f.page]);
  return (
    <div className="card">
      <div className="filters">
        <div className="field"><label>Produit</label><ProductSelect value={f.productId} onChange={(v) => set('productId', v)} allowAll /></div>
        <div className="field"><label htmlFor="mt">Type</label>
          <select id="mt" value={f.type} onChange={(e) => set('type', e.target.value)}>
            <option value="">Tous</option>{TYPES.map((t) => <option key={t} value={t}>{LABELS[t]}</option>)}</select></div>
        <div className="field"><label htmlFor="mf">Du</label><input id="mf" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></div>
        <div className="field"><label htmlFor="mto">Au</label><input id="mto" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></div>
      </div>
      <Loader loading={loading && !data} error={error}>
        <table>
          <thead><tr><th>Date</th><th>Produit</th><th>Opération</th><th className="num">Quantité</th><th className="num">Stock avant</th><th className="num">Stock après</th><th>Justification / référence</th><th>Utilisateur</th></tr></thead>
          <tbody>
            {data?.content.length === 0 && <tr><td colSpan={8} className="empty">Aucun mouvement</td></tr>}
            {data?.content.map((m) => (
              <tr key={m.id}>
                <td>{dateTime(m.createdAt)}</td><td>{m.productName}</td><td>{label(m.type)}</td>
                <td className={`num strong ${Number(m.quantity) < 0 ? 'danger' : 'success'}`}>{Number(m.quantity) > 0 ? '+' : ''}{qty(m.quantity)}</td>
                <td className="num">{qty(m.stockBefore)}</td><td className="num">{qty(m.stockAfter)}</td>
                <td>{m.reason}{m.referenceLabel && <span className="muted"> ({m.referenceLabel})</span>}</td><td>{m.userName}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination page={data} onChange={(p) => set('page', p)} />
      </Loader>
    </div>
  );
}

function Adjustment() {
  const toast = useToast();
  const [f, setF] = useState({ productId: '', type: 'AJUSTEMENT_ENTREE', quantity: '', reason: '' });
  const submit = async () => {
    try {
      const m = await stockApi.adjust({ ...f, productId: Number(f.productId), quantity: Number(f.quantity) });
      toast(`Stock de « ${m.productName} » : ${qty(m.stockBefore)} → ${qty(m.stockAfter)}`);
      setF({ ...f, quantity: '', reason: '' });
    } catch (e) { toast(errorMessage(e), 'error'); }
  };
  return (
    <div className="card" style={{ maxWidth: 720 }}>
      <h2>Ajustement de stock</h2>
      <p className="muted">Tout ajustement doit être justifié ; il est historisé dans les mouvements et le journal d'activité.</p>
      <div className="form-grid">
        <div className="field full"><label>Produit *</label><ProductSelect value={f.productId} onChange={(v) => setF({ ...f, productId: v })} /></div>
        <div className="field"><label htmlFor="at">Type d'opération</label>
          <select id="at" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            <option value="AJUSTEMENT_ENTREE">Entrée (ajustement +)</option>
            <option value="AJUSTEMENT_SORTIE">Sortie (perte, casse, ajustement −)</option>
            <option value="RETOUR_CLIENT">Retour client accepté (+)</option>
            <option value="RETOUR_FOURNISSEUR">Retour au fournisseur (−)</option>
          </select></div>
        <div className="field"><label htmlFor="aq">Quantité *</label>
          <input id="aq" type="number" min="0.001" step="any" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></div>
        <div className="field full"><label htmlFor="ar">Justification *</label>
          <textarea id="ar" maxLength={255} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
      </div>
      <button className="btn mt" disabled={!f.productId || !(Number(f.quantity) > 0) || !f.reason.trim()} onClick={submit}>Enregistrer l'ajustement</button>
    </div>
  );
}

function Inventory() {
  const toast = useToast();
  const [term, setTerm] = useState('');
  const search = useDebounce(term);
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [search]);
  // les quantités comptées restent mémorisées d'une page à l'autre (indexées par produit)
  const { data, loading, error, reload } = useAsync(() => productsApi.search({ search, active: true, page, size: PAGE_SIZE }), [search, page]);
  const [counts, setCounts] = useState({});
  const [reason, setReason] = useState('');
  const lines = Object.entries(counts).filter(([, v]) => v !== '').map(([id, v]) => ({ productId: Number(id), countedQuantity: Number(v) }));

  const submit = async () => {
    try {
      const r = await stockApi.inventory({ reason, lines });
      toast(`Inventaire validé : ${r.linesCounted} produit(s) comptés, ${r.adjustments} écart(s) corrigé(s)`);
      setCounts({});
      setReason('');
      reload();
    } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <div className="card">
      <h2>Inventaire physique</h2>
      <p className="muted">Saisissez les quantités comptées. Les écarts avec le stock théorique génèrent des mouvements « Inventaire ».</p>
      <div className="filters">
        <div className="field"><label htmlFor="is">Filtrer</label><input id="is" type="search" value={term} onChange={(e) => setTerm(e.target.value)} /></div>
        <div className="field" style={{ flex: 1 }}><label htmlFor="ir">Justification *</label>
          <input id="ir" placeholder="Ex. inventaire mensuel de décembre" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        <button className="btn" disabled={!lines.length || !reason.trim()} onClick={submit}>Valider l'inventaire ({lines.length})</button>
      </div>
      <Loader loading={loading && !data} error={error}>
        <table>
          <thead><tr><th>Produit</th><th className="num">Stock théorique</th><th className="num">Quantité comptée</th><th className="num">Écart</th></tr></thead>
          <tbody>{data?.content.map((p) => {
            const c = counts[p.id];
            const diff = c !== undefined && c !== '' ? Number(c) - Number(p.quantity) : null;
            return (
              <tr key={p.id}>
                <td>{p.name} <span className="muted">{p.sku}</span></td>
                <td className="num">{qty(p.quantity)} {p.unit}<StockPacks quantity={p.quantity} unit={p.unit} packagings={p.packagings} /></td>
                <td className="num"><input className="qty-input" type="number" min="0" step="any" aria-label={`Compté ${p.name}`}
                  value={c ?? ''} onChange={(e) => setCounts({ ...counts, [p.id]: e.target.value })} /></td>
                <td className={`num ${diff < 0 ? 'danger' : diff > 0 ? 'success' : ''}`}>{diff == null ? '' : `${diff > 0 ? '+' : ''}${qty(diff)}`}</td>
              </tr>
            );
          })}</tbody>
        </table>
        <Pagination page={data} onChange={setPage} />
      </Loader>
    </div>
  );
}

function ProductSelect({ value, onChange, allowAll }) {
  const { data } = useAsync(() => productsApi.search({ size: 200 }), []);
  return (
    <select aria-label="Produit" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allowAll ? 'Tous les produits' : 'Choisir un produit'}</option>
      {data?.content.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku}), stock {qty(p.quantity)}</option>)}
    </select>
  );
}
