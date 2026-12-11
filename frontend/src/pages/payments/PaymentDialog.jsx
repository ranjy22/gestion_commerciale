import { useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { paymentsApi } from '../../services/endpoints';
import { money } from '../../utils/format';
import Modal from '../../components/Modal';

/** Enregistre un encaissement (vente) ou un décaissement (achat fournisseur) — partiel ou total. */
export default function PaymentDialog({ kind, target, onClose, onDone }) {
  const toast = useToast();
  const methods = useAsync(() => paymentsApi.methods(true), []);
  const balance = Number(target.balance);
  const [f, setF] = useState({ paymentMethodId: '', amount: balance, transactionRef: '', notes: '' });
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const body = { ...f, paymentMethodId: Number(f.paymentMethodId || methods.data?.[0]?.id), amount: Number(f.amount) };
    try {
      const p = kind === 'sale' ? await paymentsApi.collect(target.id, body) : await paymentsApi.payPurchase(target.id, body);
      toast(`Paiement ${p.reference} enregistré`);
      onDone(p);
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  const amount = Number(f.amount);
  return (
    <Modal title={kind === 'sale' ? `Encaissement — ${target.reference}` : `Paiement fournisseur — ${target.reference}`} onClose={onClose}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn" disabled={busy || !(amount > 0) || amount > balance} onClick={save}>Enregistrer</button></>}>
      <p>Solde restant : <strong>{money(balance)}</strong></p>
      <div className="form-grid">
        <div className="field"><label htmlFor="pm">Mode de paiement</label>
          <select id="pm" value={f.paymentMethodId} onChange={(e) => setF({ ...f, paymentMethodId: e.target.value })}>
            {methods.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="am">Montant</label>
          <input id="am" type="number" min="0" max={balance} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
        <div className="field"><label htmlFor="tr">Référence de transaction</label>
          <input id="tr" value={f.transactionRef} onChange={(e) => setF({ ...f, transactionRef: e.target.value })} /></div>
        <div className="field"><label htmlFor="no">Note</label>
          <input id="no" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
      </div>
      {amount > 0 && amount < balance && <div className="alert alert-info mt">Paiement partiel : il restera {money(balance - amount)} à régler.</div>}
      {amount > balance && <div className="alert alert-error mt">Le montant dépasse le solde restant.</div>}
    </Modal>
  );
}
