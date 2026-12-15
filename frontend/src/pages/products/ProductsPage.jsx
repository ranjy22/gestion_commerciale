import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { categoriesApi, productsApi } from '../../services/endpoints';
import { downloadBlob, money, qty, today, PAGE_SIZE } from '../../utils/format';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import StockPacks from '../../components/StockPacks';
import PriceList from '../../components/PriceList';
import Badge from '../../components/Badge';

const EMPTY = { sku: '', barcode: '', name: '', description: '', categoryId: '', purchasePrice: 0, salePrice: 0,
  initialQuantity: 0, minStock: 0, unit: 'pièce', packagings: [] };

const EMPTY_PACKAGING = { id: null, name: 'Carton', factor: 12, barcode: '', salePrice: 0, active: true };

export default function ProductsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const fileRef = useRef(null);
  const [filters, setFilters] = useState({ search: '', categoryId: '', active: '', lowStock: false, page: 0 });
  const search = useDebounce(filters.search);
  const [editing, setEditing] = useState(null);
  const categories = useAsync(() => categoriesApi.list(), []);
  const { data, loading, error, reload } = useAsync(
    () => productsApi.search({ ...filters, search, size: PAGE_SIZE }),
    [search, filters.categoryId, filters.active, filters.lowStock, filters.page],
  );

  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v, page: k === 'page' ? v : 0 }));

  const toggle = async (p) => {
    try {
      await productsApi.setStatus(p.id, !p.active);
      toast(p.active ? 'Produit désactivé' : 'Produit réactivé');
      reload();
    } catch (e) { toast(errorMessage(e), 'error'); }
  };

  const exportCsv = async () => {
    try { downloadBlob(await productsApi.exportCsv(), `produits-${today()}.csv`); }
    catch (e) { toast(errorMessage(e), 'error'); }
  };

  const importCsv = async (file) => {
    if (!file) return;
    try {
      const r = await productsApi.importCsv(file);
      toast(`Import terminé : ${r.created} créé(s), ${r.updated} mis à jour`);
      reload();
    } catch (e) { toast(errorMessage(e), 'error'); }
    fileRef.current.value = '';
  };

  return (
    <>
      <div className="page-header">
        <h1>Produits</h1>
        {isAdmin && (
          <div className="actions">
            <button className="btn btn-secondary" onClick={exportCsv}>⇩ Exporter (CSV)</button>
            <button className="btn btn-secondary" onClick={() => fileRef.current.click()}>⇧ Importer (CSV)</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => importCsv(e.target.files[0])} />
            <button className="btn" onClick={() => setEditing(EMPTY)}>＋ Nouveau produit</button>
          </div>
        )}
      </div>
      <div className="card">
        <div className="filters">
          <div className="field"><label htmlFor="ps">Recherche</label>
            <input id="ps" type="search" placeholder="Nom, référence ou code-barres" value={filters.search}
              onChange={(e) => set('search', e.target.value)} /></div>
          <div className="field"><label htmlFor="pc">Catégorie</label>
            <select id="pc" value={filters.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
              <option value="">Toutes</option>
              {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></div>
          {isAdmin && (
            <div className="field"><label htmlFor="pa">Statut</label>
              <select id="pa" value={filters.active} onChange={(e) => set('active', e.target.value)}>
                <option value="">Tous</option><option value="true">Actifs</option><option value="false">Inactifs</option>
              </select></div>
          )}
          <label className="checkbox"><input type="checkbox" checked={filters.lowStock}
            onChange={(e) => set('lowStock', e.target.checked)} /> Stock faible uniquement</label>
        </div>
        <Loader loading={loading && !data} error={error}>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Référence</th><th>Désignation</th><th>Catégorie</th>
                  {isAdmin && <th className="num">Prix d'achat</th>}
                  <th className="num">Prix de vente</th><th className="num">Stock</th><th>État</th>
                  {isAdmin && <th />}
                </tr>
              </thead>
              <tbody>
                {data?.content.length === 0 && <tr><td colSpan={8} className="empty">Aucun produit</td></tr>}
                {data?.content.map((p) => (
                  <tr key={p.id}>
                    <td>{p.sku}{p.barcode && <div className="muted">{p.barcode}</div>}</td>
                    <td><strong>{p.name}</strong></td>
                    <td>{p.categoryName}</td>
                    {isAdmin && <td className="num"><PriceList unit={p.unit} price={p.purchasePrice} packagings={p.packagings}
                      packPrice={(pk) => Number(p.purchasePrice) * Number(pk.factor)} showPerUnit={false} /></td>}
                    <td className="num"><PriceList unit={p.unit} price={p.salePrice} packagings={p.packagings} /></td>
                    <td className="num">{qty(p.quantity)} {p.unit}
                      <StockPacks quantity={p.quantity} unit={p.unit} packagings={p.packagings} />
                      {Number(p.reservedQuantity) > 0 && <div className="muted">dont {qty(p.reservedQuantity)} réservé · dispo {qty(p.availableQuantity)}</div>}</td>
                    <td>
                      {!p.active ? <Badge kind="neutral" text="Inactif" />
                        : Number(p.quantity) <= 0 ? <Badge kind="bad" text="⛔ Rupture" />
                          : p.lowStock ? <Badge kind="warn" text="⚠ Stock faible" /> : <Badge kind="ok" text="✓ Disponible" />}
                    </td>
                    {isAdmin && (
                      <td className="actions">
                        <Link className="btn btn-secondary btn-sm" to={`/stock?tab=movements&productId=${p.id}`}>Mouvements</Link>{' '}
                        <button className="btn btn-secondary btn-sm" onClick={() => setEditing(p)}>Modifier</button>{' '}
                        <button className="btn btn-secondary btn-sm" onClick={() => toggle(p)}>{p.active ? 'Désactiver' : 'Activer'}</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data} onChange={(p) => set('page', p)} />
        </Loader>
        {isAdmin && (
          <p className="muted">Format CSV (séparateur « ; ») : sku;code_barres;nom;categorie;prix_achat;prix_vente;quantite;stock_min;unite;actif;description.
            La quantité n'est prise en compte que pour les nouveaux produits (stock initial).</p>
        )}
      </div>
      {editing && (
        <ProductForm product={editing} categories={categories.data || []} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }} />
      )}
    </>
  );
}

function ProductForm({ product, categories, onClose, onSaved }) {
  const toast = useToast();
  const isNew = !product.id;
  const [f, setF] = useState({ ...EMPTY, ...product, categoryId: product.categoryId || '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Conditionnements (vente et achat en gros) : le stock reste compté dans l'unité de base
  const packagings = f.packagings || [];
  const setPackagings = (list) => setF({ ...f, packagings: list });
  const setPk = (i, k, v) => setPackagings(packagings.map((pk, j) => (j === i ? { ...pk, [k]: v } : pk)));
  const addPk = () => setPackagings([...packagings, {
    ...EMPTY_PACKAGING,
    name: packagings.length === 0 ? 'Carton' : 'Paquet',
    salePrice: Math.round(Number(f.salePrice || 0) * EMPTY_PACKAGING.factor),
  }]);
  const removePk = (i) => setPackagings(packagings.filter((_, j) => j !== i));
  const packagingsValid = packagings.every((pk) => pk.name.trim() && Number(pk.factor) > 0 && Number(pk.salePrice) >= 0);

  const save = async () => {
    setBusy(true);
    const body = {
      ...f, categoryId: f.categoryId || null, initialQuantity: isNew ? f.initialQuantity : null,
      packagings: packagings.map((pk) => ({
        id: pk.id || null, name: pk.name.trim(), factor: Number(pk.factor), barcode: pk.barcode?.trim() || null,
        salePrice: Number(pk.salePrice), active: pk.active !== false,
      })),
    };
    try {
      if (isNew) await productsApi.create(body); else await productsApi.update(product.id, body);
      toast(isNew ? 'Produit créé' : 'Produit modifié');
      onSaved();
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <Modal title={isNew ? 'Nouveau produit' : `Modifier ${product.name}`} onClose={onClose} size="lg"
      footer={<><button className="btn btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn" disabled={busy || !f.sku || !f.name || !packagingsValid} onClick={save}>Enregistrer</button></>}>
      <div className="form-grid">
        <div className="field"><label htmlFor="sku">Référence (SKU) *</label><input id="sku" value={f.sku} onChange={set('sku')} /></div>
        <div className="field"><label htmlFor="bc">Code-barres</label><input id="bc" value={f.barcode || ''} onChange={set('barcode')} /></div>
        <div className="field full"><label htmlFor="nm">Désignation *</label><input id="nm" value={f.name} onChange={set('name')} /></div>
        <div className="field"><label htmlFor="cat">Catégorie</label>
          <select id="cat" value={f.categoryId} onChange={set('categoryId')}>
            <option value="">Aucune</option>
            {categories.filter((c) => c.active || c.id === f.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="un">Unité</label>
          <input id="un" list="units" value={f.unit} onChange={set('unit')} />
          <datalist id="units"><option value="pièce" /><option value="kg" /><option value="litre" /><option value="carton" /><option value="sac" /><option value="mètre" /></datalist></div>
        <div className="field"><label htmlFor="pp">Prix d'achat par {f.unit || 'unité'} (Ar)</label><input id="pp" type="number" min="0" value={f.purchasePrice} onChange={set('purchasePrice')} /></div>
        <div className="field"><label htmlFor="sp">Prix de vente par {f.unit || 'unité'} (Ar)</label><input id="sp" type="number" min="0" value={f.salePrice} onChange={set('salePrice')} /></div>
        {isNew ? (
          <div className="field"><label htmlFor="iq">Stock initial</label><input id="iq" type="number" min="0" step="any" value={f.initialQuantity} onChange={set('initialQuantity')} /></div>
        ) : (
          <div className="field"><label>Stock actuel</label><input disabled value={`${qty(product.quantity)} ${product.unit} (via ajustement de stock)`} /></div>
        )}
        <div className="field"><label htmlFor="ms">Stock minimal (seuil d'alerte)</label><input id="ms" type="number" min="0" step="any" value={f.minStock} onChange={set('minStock')} /></div>
        <div className="field full"><label htmlFor="ds">Description</label><textarea id="ds" value={f.description || ''} onChange={set('description')} /></div>
      </div>

      <div className="packagings mt">
        <div className="flex">
          <h3 style={{ margin: 0 }}>Conditionnements (vente et achat en gros)</h3>
          <span className="spacer" />
          <button type="button" className="btn btn-secondary btn-sm" onClick={addPk}>＋ Ajouter un conditionnement</button>
        </div>
        <p className="muted">Prix au détail : {money(f.salePrice)} par {f.unit || 'unité'}. Un conditionnement (carton, paquet…)
          contient plusieurs {f.unit || 'unités'} et a son propre prix de gros. Le stock reste compté en {f.unit || 'unités'}.</p>
        {packagings.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nom</th><th className="num">Contient ({f.unit || 'unités'})</th><th className="num">Prix de vente (Ar)</th>
                <th className="num">Prix par {f.unit || 'unité'}</th><th>Code-barres</th><th>Actif</th><th /></tr></thead>
              <tbody>
                {packagings.map((pk, i) => {
                  const perUnit = Number(pk.factor) > 0 ? Number(pk.salePrice) / Number(pk.factor) : 0;
                  const saving = Number(f.salePrice) > 0 ? Math.round((1 - perUnit / Number(f.salePrice)) * 100) : 0;
                  return (
                    <tr key={pk.id || `new-${i}`}>
                      <td><input aria-label="Nom du conditionnement" list="packaging-names" maxLength={30} value={pk.name}
                        onChange={(e) => setPk(i, 'name', e.target.value)} /></td>
                      <td className="num"><input className="qty-input" type="number" min="0.001" step="any" aria-label="Nombre d'unités"
                        value={pk.factor} onChange={(e) => setPk(i, 'factor', e.target.value)} /></td>
                      <td className="num"><input className="price-input" type="number" min="0" aria-label="Prix du conditionnement"
                        value={pk.salePrice} onChange={(e) => setPk(i, 'salePrice', e.target.value)} /></td>
                      <td className="num">{money(perUnit)}
                        {saving > 0 && <div className="muted">−{saving} % vs détail</div>}</td>
                      <td><input aria-label="Code-barres du conditionnement" value={pk.barcode || ''}
                        onChange={(e) => setPk(i, 'barcode', e.target.value)} /></td>
                      <td><input type="checkbox" aria-label="Conditionnement actif" checked={pk.active !== false}
                        onChange={(e) => setPk(i, 'active', e.target.checked)} /></td>
                      <td><button type="button" className="btn btn-link danger" aria-label={`Supprimer ${pk.name}`}
                        title="Supprimer" onClick={() => removePk(i)}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <datalist id="packaging-names"><option value="Carton" /><option value="Paquet" /><option value="Pack" />
          <option value="Sac" /><option value="Caisse" /><option value="Boîte" /><option value="Douzaine" /></datalist>
      </div>
    </Modal>
  );
}
