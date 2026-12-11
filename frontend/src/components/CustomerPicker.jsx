import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useDebounce } from '../hooks/useAsync';
import { errorMessage } from '../services/api';
import { customersApi } from '../services/endpoints';
import Modal from './Modal';

/** Sélection d'un client, avec création rapide pendant la vente (permission CLIENT_CREER). */
export default function CustomerPicker({ value, onChange }) {
  const { can } = useAuth();
  const toast = useToast();
  const [term, setTerm] = useState('');
  const q = useDebounce(term);
  const [results, setResults] = useState([]);
  const [creating, setCreating] = useState(null);

  useEffect(() => {
    if (!q.trim()) { setResults([]); return; }
    customersApi.search({ search: q, size: 8 }).then((r) => setResults(r.content)).catch(() => setResults([]));
  }, [q]);

  const create = async () => {
    try {
      const c = await customersApi.create(creating);
      onChange(c);
      setCreating(null);
      setTerm('');
      toast('Client créé');
    } catch (e) { toast(errorMessage(e), 'error'); }
  };

  if (value) {
    return (
      <div className="flex">
        <div><strong>{value.name}</strong>{value.phone && <span className="muted"> · {value.phone}</span>}</div>
        <span className="spacer" />
        <button className="btn btn-secondary btn-sm" onClick={() => onChange(null)}>Retirer</button>
      </div>
    );
  }

  return (
    <div style={{ position: 'relative' }}>
      <div className="flex">
        <input type="search" aria-label="Rechercher un client" placeholder="Client comptant — rechercher (nom, téléphone)…"
          value={term} onChange={(e) => setTerm(e.target.value)} />
        {can('CLIENT_CREER') && (
          <button className="btn btn-secondary" onClick={() => setCreating({ name: term, phone: '', email: '', address: '' })}>＋ Client</button>
        )}
      </div>
      {results.length > 0 && (
        <div className="card" style={{ position: 'absolute', zIndex: 10, left: 0, right: 0, padding: 4, marginTop: 4 }}>
          {results.map((c) => (
            <button key={c.id} className="btn btn-secondary" style={{ width: '100%', justifyContent: 'flex-start', border: 'none' }}
              onClick={() => { onChange(c); setTerm(''); setResults([]); }}>
              {c.name} <span className="muted">{c.phone}</span>
            </button>
          ))}
        </div>
      )}
      {creating && (
        <Modal title="Nouveau client" onClose={() => setCreating(null)}
          footer={<><button className="btn btn-secondary" onClick={() => setCreating(null)}>Annuler</button>
            <button className="btn" disabled={!creating.name.trim()} onClick={create}>Créer</button></>}>
          <div className="form-grid">
            {[['name', 'Nom *'], ['phone', 'Téléphone'], ['email', 'Email'], ['address', 'Adresse']].map(([k, l]) => (
              <div className="field" key={k}><label htmlFor={`nc-${k}`}>{l}</label>
                <input id={`nc-${k}`} value={creating[k]} onChange={(e) => setCreating({ ...creating, [k]: e.target.value })} /></div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
