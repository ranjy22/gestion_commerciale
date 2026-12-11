import { useState } from 'react';
import Modal from './Modal';

/** Demande un motif obligatoire (annulations, refus...) : chaque opération sensible est justifiée. */
export default function ReasonDialog({ title, message, confirmLabel = 'Confirmer', danger, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { await onConfirm(reason.trim()); } finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button className="btn btn-secondary" onClick={onClose}>Fermer</button>
      <button className={`btn ${danger ? 'btn-danger' : ''}`} disabled={!reason.trim() || busy} onClick={submit}>{confirmLabel}</button>
    </>}>
      {message && <p>{message}</p>}
      <div className="field">
        <label htmlFor="reason">Motif (obligatoire)</label>
        <textarea id="reason" autoFocus maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
}
