import { useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { useAsync, usePagedList } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { categoriesApi } from '../../services/endpoints';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';

export default function CategoriesPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => categoriesApi.list(), []);
  const [editing, setEditing] = useState(null);
  const paged = usePagedList(data);

  const save = async () => {
    try {
      if (editing.id) await categoriesApi.update(editing.id, editing);
      else await categoriesApi.create(editing);
      toast('Catégorie enregistrée');
      setEditing(null);
      reload();
    } catch (e) { toast(errorMessage(e), 'error'); }
  };

  const toggle = async (c) => {
    try { await categoriesApi.setStatus(c.id, !c.active); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <>
      <div className="page-header">
        <h1>Catégories</h1>
        <button className="btn" onClick={() => setEditing({ name: '', description: '' })}>＋ Nouvelle catégorie</button>
      </div>
      <div className="card">
        <Loader loading={loading} error={error}>
          <table>
            <thead><tr><th>Nom</th><th>Description</th><th className="num">Produits</th><th>Statut</th><th /></tr></thead>
            <tbody>
              {paged.items.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong></td>
                  <td>{c.description}</td>
                  <td className="num">{c.productCount}</td>
                  <td>{c.active ? <Badge kind="ok" text="Active" /> : <Badge kind="neutral" text="Inactive" />}</td>
                  <td className="actions">
                    <button className="btn btn-secondary btn-sm" onClick={() => setEditing(c)}>Modifier</button>{' '}
                    <button className="btn btn-secondary btn-sm" onClick={() => toggle(c)}>{c.active ? 'Désactiver' : 'Activer'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={paged.page} onChange={paged.setPage} />
        </Loader>
      </div>
      {editing && (
        <Modal title={editing.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={() => setEditing(null)}
          footer={<><button className="btn btn-secondary" onClick={() => setEditing(null)}>Annuler</button>
            <button className="btn" disabled={!editing.name?.trim()} onClick={save}>Enregistrer</button></>}>
          <div className="field mb"><label htmlFor="cn">Nom *</label>
            <input id="cn" autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="cd">Description</label>
            <textarea id="cd" value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
        </Modal>
      )}
    </>
  );
}
