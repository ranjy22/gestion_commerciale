/** Champ de formulaire avec libellé associé. */
export default function Field({ label, children, full, id }) {
  return (
    <div className={`field ${full ? 'full' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}
