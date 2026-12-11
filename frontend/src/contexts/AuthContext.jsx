import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { tokenStore } from '../services/api';
import { authApi } from '../services/endpoints';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  useEffect(() => {
    if (!tokenStore.get()) return;
    authApi.me().then(setUser).catch(() => tokenStore.clear()).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (username, password) => {
    const res = await authApi.login(username, password);
    tokenStore.set(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } catch { /* jeton expiré : rien à faire */ }
    tokenStore.clear();
    setUser(null);
  }, []);

  const value = useMemo(() => {
    const isAdmin = user?.role === 'ADMIN';
    const isCashier = user?.role === 'CAISSIER';
    return {
      user,
      loading,
      isAdmin,
      isCashier,
      isSeller: user?.role === 'VENDEUR',
      /** Accès à l'interface caisse (caissier ou administrateur). */
      canCashDesk: isAdmin || isCashier,
      /** L'administrateur possède toutes les permissions (même règle que le backend). */
      can: (perm) => isAdmin || !!user?.permissions?.includes(perm),
      login,
      logout,
      refresh: () => authApi.me().then(setUser),
    };
  }, [user, loading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
