import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <div className="empty">Chargement…</div>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

/** Interface caisse : tenue par l'administrateur. */
export function RequireCashDesk() {
  const { canCashDesk } = useAuth();
  return canCashDesk ? <Outlet /> : <Navigate to="/" replace />;
}

/** Garde d'interface uniquement : les droits sont vérifiés par le backend. */
export function RequireAdmin() {
  const { isAdmin } = useAuth();
  return isAdmin ? <Outlet /> : <Navigate to="/" replace />;
}
