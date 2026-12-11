export default function Loader({ error, loading, children }) {
  if (error) return <div className="alert alert-error">{error}</div>;
  if (loading) return <div className="empty">Chargement…</div>;
  return children;
}
