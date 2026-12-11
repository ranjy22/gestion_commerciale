import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, useDebounce } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { categoriesApi, productsApi } from '../../services/endpoints';
import { downloadBlob, money, qty, today } from '../../utils/format';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

const EMPTY = { sku: '', barcode: '', name: '', description: '', categoryId: '', purchasePrice: 0, salePrice: 0,
  initialQuantity: 0, minStock: 0, unit: 'pièce' };

export default function ProductsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const fileRef = useRef(null);
  const [filters, setFilters] = useState({ search: '', categoryId: '', active: '', lowStock: false, page: 0 });
  const search = useDebounce(filters.search);
  const [editing, setEditing] = useState(null);
  const categories = useAsync(() => categoriesApi.list(), []);
  const { data, loading, error, reload } = useAsync(
    () => productsApi.search({ ...filters, search, size: 20 }),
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
                    {isAdmin && <td className="num">{money(p.purchasePrice)}</td>}
                    <td className="num">{money(p.salePrice)}</td>
                    <td className="num">{qty(p.quantity)} {p.unit}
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

  const save = async () => {
    setBusy(true);
    const body = { ...f, categoryId: f.categoryId || null, initialQuantity: isNew ? f.initialQuantity : null };
    try {
      if (isNew) await productsApi.create(body); else await productsApi.update(product.id, body);
      toast(isNew ? 'Produit créé' : 'Produit modifié');
      onSaved();
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <Modal title={isNew ? 'Nouveau produit' : `Modifier ${product.name}`} onClose={onClose} size="lg"
      footer={<><button className="btn btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn" disabled={busy || !f.sku || !f.name} onClick={save}>Enregistrer</button></>}>
      <div className="form-grid">
        <div className="field"><label htmlFor="sku">Référence (SKU) *</label><input id="sku" value={f.sku} onChange={set('sku')} /></div>
        <div className="field"><label htmlFor="bc">Code-barres</label><input id="bc" value={f.barcode || ''} onChange={set('barcode')} /></div>
        <div className="field full"><label htmlFor="nm">Désignation *</label><input id="nm" value={f.name} onChange={set('name')} /></div>
        <div className="field"><label htmlFor="cat">Catégorie</label>
          <select id="cat" value={f.categoryId} onChange={set('categoryId')}>
            <option value="">— Aucune —</option>
            {categories.filter((c) => c.active || c.id === f.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="un">Unité</label>
          <input id="un" list="units" value={f.unit} onChange={set('unit')} />
          <datalist id="units"><option value="pièce" /><option value="kg" /><option value="litre" /><option value="carton" /><option value="sac" /><option value="mètre" /></datalist></div>
        <div className="field"><label htmlFor="pp">Prix d'achat (Ar)</label><input id="pp" type="number" min="0" value={f.purchasePrice} onChange={set('purchasePrice')} /></div>
        <div className="field"><label htmlFor="sp">Prix de vente (Ar)</label><input id="sp" type="number" min="0" value={f.salePrice} onChange={set('salePrice')} /></div>
        {isNew ? (
          <div className="field"><label htmlFor="iq">Stock initial</label><input id="iq" type="number" min="0" step="any" value={f.initialQuantity} onChange={set('initialQuantity')} /></div>
        ) : (
          <div className="field"><label>Stock actuel</label><input disabled value={`${qty(product.quantity)} ${product.unit} (via ajustement de stock)`} /></div>
        )}
        <div className="field"><label htmlFor="ms">Stock minimal (seuil d'alerte)</label><input id="ms" type="number" min="0" step="any" value={f.minStock} onChange={set('minStock')} /></div>
        <div className="field full"><label htmlFor="ds">Description</label><textarea id="ds" value={f.description || ''} onChange={set('description')} /></div>
      </div>
    </Modal>
  );
}
