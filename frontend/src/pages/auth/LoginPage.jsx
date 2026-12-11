import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { errorMessage } from '../../services/api';
import loginBg from '../../assets/login-bg.jpg';
import PasswordInput from '../../components/PasswordInput';

// Opacité de l'image de fond du formulaire (0 = invisible, 1 = image pleine)
const LOGIN_BG_OPACITY = 0.35;
// Cadrage de l'image : partie droite de la photo (cartons et caddie)
const LOGIN_BG_POSITION = '78% center';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(form.username, form.password);
      navigate('/');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}
        style={{ '--login-bg': `url(${loginBg})`, '--login-bg-opacity': LOGIN_BG_OPACITY, '--login-bg-position': LOGIN_BG_POSITION }}>
        <h1>Gestion commerciale</h1>
        <p>Connectez-vous à votre espace</p>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="field mb">
          <label htmlFor="u">Identifiant</label>
          <input id="u" autoFocus autoComplete="username" value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })} />
        </div>
        <div className="field mb">
          <label htmlFor="p">Mot de passe</label>
          <PasswordInput id="p" autoComplete="current-password" value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </div>
        <button className="btn btn-lg" style={{ width: '100%' }} disabled={busy || !form.username || !form.password}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </div>
  );
}
