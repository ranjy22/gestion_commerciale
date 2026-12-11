import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { errorMessage } from '../../services/api';
import { authApi } from '../../services/endpoints';
import { label } from '../../utils/format';
import PasswordInput from '../../components/PasswordInput';

const FIELDS = [
  ['currentPassword', 'Mot de passe actuel'],
  ['newPassword', 'Nouveau mot de passe (8 caractères minimum)'],
  ['confirm', 'Confirmation du nouveau mot de passe'],
];

export default function ProfilePage() {
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });

  const submit = async (e) => {
    e.preventDefault();
    if (f.newPassword !== f.confirm) return toast('Les mots de passe ne correspondent pas', 'error');
    try {
      await authApi.changePassword({ currentPassword: f.currentPassword, newPassword: f.newPassword });
      toast('Mot de passe modifié');
      setF({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <>
      <div className="page-header"><h1>Mon compte</h1></div>
      <div className="grid grid-2">
        <div className="card">
          <h2>Informations</h2>
          <p><strong>{user.fullName}</strong> ({user.username})</p>
          <p>Rôle : {label(user.role)}</p>
          {user.role !== 'ADMIN' && (
            <>
              <h3>Mes autorisations</h3>
              {user.permissions.length ? <ul>{user.permissions.map((p) => <li key={p}>{p}</li>)}</ul>
                : <p className="muted">Aucune autorisation particulière</p>}
            </>
          )}
        </div>
        <form className="card" onSubmit={submit}>
          <h2>Changer mon mot de passe</h2>
          {FIELDS.map(([k, l]) => (
            <div className="field mb" key={k}>
              <label htmlFor={k}>{l}</label>
              <PasswordInput id={k} autoComplete={k === 'currentPassword' ? 'current-password' : 'new-password'}
                value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            </div>
          ))}
          <button className="btn" disabled={!f.currentPassword || f.newPassword.length < 8}>Enregistrer</button>
        </form>
      </div>
    </>
  );
}
