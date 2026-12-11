import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { usersApi } from '../../services/endpoints';
import { dateTime, label } from '../../utils/format';
import Modal from '../../components/Modal';
import Loader from '../../components/Loader';
import Badge from '../../components/Badge';
import Pagination from '../../components/Pagination';
import PasswordInput from '../../components/PasswordInput';

/** Permissions par défaut selon le rôle (le caissier a implicitement celles de la caisse). */
const DEFAULT_PERMS = { VENDEUR: ['CLIENT_CREER'], CAISSIER: [], ADMIN: [] };
/** Permissions configurables proposées pour chaque rôle. */
const CONFIGURABLE = {
  VENDEUR: ['VENTE_REMISE', 'VENTE_MODIFIER_PRIX', 'COMMANDE_MODIFIER', 'VENTE_ANNULER', 'CLIENT_CREER', 'CLIENT_MODIFIER'],
  CAISSIER: ['VENTE_CREDIT', 'VENTE_REMISE', 'VENTE_MODIFIER_PRIX', 'CLIENT_MODIFIER'],
};
const CASHIER_IMPLICIT = 'encaisser, imprimer les tickets, créer des clients';

export default function UsersPage() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('users');
  const { data, loading, error, reload } = useAsync(() => usersApi.list(), []);
  const perms = useAsync(() => usersApi.permissions(), []);
  const [editing, setEditing] = useState(null);
  const [resetting, setResetting] = useState(null);

  const run = async (fn, msg) => {
    try { await fn(); toast(msg); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <>
      <div className="page-header">
        <h1>Utilisateurs</h1>
        <div className="actions">
          <button className="btn btn-secondary" onClick={() => setEditing({ username: '', password: '', fullName: '', email: '', phone: '', role: 'CAISSIER', permissions: DEFAULT_PERMS.CAISSIER })}>
            ＋ Nouveau caissier
          </button>
          <button className="btn" onClick={() => setEditing({ username: '', password: '', fullName: '', email: '', phone: '', role: 'VENDEUR', permissions: DEFAULT_PERMS.VENDEUR })}>
            ＋ Nouveau vendeur
          </button>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>Comptes</button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>Historique des connexions</button>
      </div>
      {tab === 'history' ? <LoginHistory /> : (
        <div className="card">
          <Loader loading={loading} error={error}>
            <table>
              <thead><tr><th>Nom</th><th>Identifiant</th><th>Rôle</th><th>Permissions</th><th>Dernière connexion</th><th>Statut</th><th /></tr></thead>
              <tbody>
                {data?.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.fullName}</strong>{u.phone && <div className="muted">{u.phone}</div>}</td>
                    <td>{u.username}</td>
                    <td><Badge kind={u.role === 'ADMIN' ? 'info' : 'neutral'} text={label(u.role)} /></td>
                    <td style={{ maxWidth: 300 }}>{u.role === 'ADMIN' ? <span className="muted">Toutes</span> : (
                      <>
                        {u.role === 'CAISSIER' && <div className="muted">Caisse ({CASHIER_IMPLICIT})</div>}
                        {u.permissions.map((p) => perms.data?.find((x) => x.code === p)?.libelle || p).join(', ')
                          || (u.role === 'VENDEUR' && <span className="muted">Aucune</span>)}
                      </>
                    )}</td>
                    <td>{dateTime(u.lastLoginAt) || <span className="muted">Jamais</span>}</td>
                    <td>{u.active ? <Badge kind="ok" text="Actif" /> : <Badge kind="bad" text="Désactivé" />}</td>
                    <td className="actions">
                      <button className="btn btn-secondary btn-sm" onClick={() => setEditing(u)}>Modifier</button>{' '}
                      <button className="btn btn-secondary btn-sm" onClick={() => setResetting(u)}>Mot de passe</button>{' '}
                      {u.id !== me.id && (
                        <>
                          <button className="btn btn-secondary btn-sm" onClick={() => run(() => usersApi.setStatus(u.id, !u.active), u.active ? 'Compte désactivé' : 'Compte activé')}>
                            {u.active ? 'Désactiver' : 'Activer'}</button>{' '}
                          <button className="btn btn-secondary btn-sm danger" onClick={() => run(() => usersApi.remove(u.id), 'Compte supprimé')}>Supprimer</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted">La suppression est logique : le compte reste lié à ses ventes pour la traçabilité.</p>
          </Loader>
        </div>
      )}
      {editing && <UserForm user={editing} permissions={perms.data || []} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); reload(); }} />}
      {resetting && <ResetPassword user={resetting} onClose={() => setResetting(null)} />}
    </>
  );
}

function UserForm({ user, permissions, onClose, onSaved }) {
  const toast = useToast();
  const isNew = !user.id;
  const [f, setF] = useState({ ...user, permissions: [...(user.permissions || [])] });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const togglePerm = (code) => setF({ ...f, permissions: f.permissions.includes(code) ? f.permissions.filter((p) => p !== code) : [...f.permissions, code] });

  const save = async () => {
    try {
      if (isNew) await usersApi.create(f);
      else await usersApi.update(user.id, { fullName: f.fullName, email: f.email, phone: f.phone, role: f.role, permissions: f.permissions });
      toast('Utilisateur enregistré');
      onSaved();
    } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <Modal title={isNew ? 'Nouveau compte' : `Modifier ${user.fullName}`} size="lg" onClose={onClose}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn" disabled={!f.fullName || (isNew && (!f.username || (f.password || '').length < 8))} onClick={save}>Enregistrer</button></>}>
      <div className="form-grid">
        {isNew && <div className="field"><label htmlFor="u-un">Identifiant *</label><input id="u-un" value={f.username} onChange={set('username')} /></div>}
        {isNew && (
          <div className="field"><label htmlFor="u-pw">Mot de passe * (8 caractères min.)</label>
            <PasswordInput id="u-pw" autoComplete="new-password" value={f.password} onChange={set('password')} />
            {f.password && f.password.length < 8 && <small className="danger">Encore {8 - f.password.length} caractère(s) minimum</small>}
          </div>
        )}
        <div className="field"><label htmlFor="u-fn">Nom complet *</label><input id="u-fn" value={f.fullName} onChange={set('fullName')} /></div>
        <div className="field"><label htmlFor="u-rl">Rôle</label>
          <select id="u-rl" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value, permissions: DEFAULT_PERMS[e.target.value] })}>
            <option value="VENDEUR">Vendeur (prise de commandes)</option>
            <option value="CAISSIER">Caissier (encaissement)</option>
            <option value="ADMIN">Administrateur</option>
          </select></div>
        <div className="field"><label htmlFor="u-em">Email</label><input id="u-em" value={f.email || ''} onChange={set('email')} /></div>
        <div className="field"><label htmlFor="u-ph">Téléphone</label><input id="u-ph" value={f.phone || ''} onChange={set('phone')} /></div>
      </div>
      {CONFIGURABLE[f.role] ? (
        <div className="mt">
          <h3>Permissions {f.role === 'CAISSIER' ? 'du caissier' : 'du vendeur'}</h3>
          {f.role === 'CAISSIER'
            ? <div className="alert alert-info">Le caissier peut toujours : {CASHIER_IMPLICIT}.</div>
            : <div className="alert alert-info">Le vendeur prend les commandes et les transmet à la caisse ; il ne confirme jamais de paiement.</div>}
          {permissions.filter((p) => CONFIGURABLE[f.role].includes(p.code)).map((p) => (
            <label key={p.code} className="checkbox" style={{ marginBottom: 6 }}>
              <input type="checkbox" checked={f.permissions.includes(p.code)} onChange={() => togglePerm(p.code)} />
              <span><strong>{p.libelle}</strong> <span className="muted">— {p.description}</span></span>
            </label>
          ))}
        </div>
      ) : <div className="alert alert-info mt">L'administrateur dispose de toutes les permissions.</div>}
    </Modal>
  );
}

function ResetPassword({ user, onClose }) {
  const toast = useToast();
  const [pw, setPw] = useState('');
  const save = async () => {
    try { await usersApi.resetPassword(user.id, pw); toast('Mot de passe réinitialisé'); onClose(); }
    catch (e) { toast(errorMessage(e), 'error'); }
  };
  return (
    <Modal title={`Réinitialiser le mot de passe de ${user.fullName}`} onClose={onClose}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn" disabled={pw.length < 8} onClick={save}>Réinitialiser</button></>}>
      <div className="field"><label htmlFor="rp">Nouveau mot de passe (8 caractères min.)</label>
        <PasswordInput id="rp" autoFocus autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
    </Modal>
  );
}

function LoginHistory() {
  const [page, setPage] = useState(0);
  const { data, loading, error } = useAsync(() => usersApi.loginHistory({ page, size: 30 }), [page]);
  return (
    <div className="card">
      <Loader loading={loading && !data} error={error}>
        <table>
          <thead><tr><th>Date</th><th>Identifiant</th><th>Résultat</th><th>Adresse IP</th><th>Navigateur</th></tr></thead>
          <tbody>{data?.content.map((h) => (
            <tr key={h.id}><td>{dateTime(h.createdAt)}</td><td>{h.username}</td>
              <td>{h.success ? <Badge kind="ok" text="✓ Réussie" /> : <Badge kind="bad" text="✕ Échec" />}</td>
              <td>{h.ipAddress}</td><td className="muted" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.userAgent}</td></tr>
          ))}</tbody>
        </table>
        <Pagination page={data} onChange={setPage} />
      </Loader>
    </div>
  );
}
