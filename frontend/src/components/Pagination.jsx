export default function Pagination({ page, onChange }) {
  if (!page || page.totalPages <= 1) {
    return page ? <div className="pagination">{page.totalElements} élément(s)</div> : null;
  }
  return (
    <div className="pagination">
      <span>{page.totalElements} élément(s) — page {page.page + 1} / {page.totalPages}</span>
      <button className="btn btn-secondary btn-sm" disabled={page.page === 0} onClick={() => onChange(page.page - 1)}>‹ Précédent</button>
      <button className="btn btn-secondary btn-sm" disabled={page.page + 1 >= page.totalPages} onClick={() => onChange(page.page + 1)}>Suivant ›</button>
    </div>
  );
}
