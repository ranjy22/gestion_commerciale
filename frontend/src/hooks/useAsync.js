import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../services/api';
import { PAGE_SIZE } from '../utils/format';

/** Charge des données et expose { data, loading, error, reload }. */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);

  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    return run()
      .then((data) => setState({ data, loading: false, error: null }))
      .catch((e) => setState({ data: null, loading: false, error: errorMessage(e) }));
  }, [run]);

  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

/**
 * Pagination côté navigateur d'une liste déjà chargée en entier (catégories, utilisateurs) :
 * renvoie les éléments de la page courante et un objet compatible avec <Pagination>.
 */
export function usePagedList(list, size = PAGE_SIZE) {
  const [page, setPage] = useState(0);
  const all = list || [];
  const totalPages = Math.max(1, Math.ceil(all.length / size));
  const current = Math.min(page, totalPages - 1); // la liste a pu raccourcir (suppression, filtre)
  return {
    items: all.slice(current * size, (current + 1) * size),
    page: { page: current, totalPages, totalElements: all.length },
    setPage,
  };
}

/** Valeur « retardée » pour la recherche au clavier. */
export function useDebounce(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}
