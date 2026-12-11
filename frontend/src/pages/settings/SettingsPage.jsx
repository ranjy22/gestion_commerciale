import { useEffect, useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { errorMessage } from '../../services/api';
import { paymentsApi, settingsApi } from '../../services/endpoints';
import { label } from '../../utils/format';
import Modal from '../../components/Modal';
import Ticket from '../../components/Ticket';
import Badge from '../../components/Badge';

const COMPANY_FIELDS = [['name', "Nom de l'entreprise *"], ['address', 'Adresse'], ['phone', 'Téléphone'], ['email', 'Email'],
  ['nif', 'NIF'], ['stat', 'STAT'], ['rcs', 'RCS'], ['currencyCode', 'Code devise'], ['currencySymbol', 'Symbole devise'],
  ['ticketHeader', 'En-tête du ticket'], ['ticketFooter', 'Pied du ticket']];

const SAMPLE = {
  invoiceNumber: 'FAC-2026-000123', type: 'FACTURE', status: 'EMISE', issueDate: new Date().toISOString(),
  saleReference: 'VTE-2026-000123', sellerName: 'Vendeur', customerName: 'Client exemple',
  lines: [
    { name: 'Produit A', quantity: 2, unit: 'pièce', unitPrice: 10000, discountAmount: 0, lineTotal: 20000 },
    { name: 'Produit B', quantity: 3, unit: 'pièce', unitPrice: 5000, discountAmount: 0, lineTotal: 15000 },
  ],
  subtotal: 35000, lineDiscounts: 0, globalDiscount: 0, totalAmount: 35000, amountPaid: 35000, balance: 0,
  amountTendered: 40000, changeDue: 5000, payments: [{ reference: 'REC-1', method: 'Espèces', direction: 'ENCAISSEMENT', amount: 35000 }],
};

export default function SettingsPage() {
  const toast = useToast();
  const [company, setCompany] = useState(null);
  const methods = useAsync(() => paymentsApi.methods(), []);
  const [method, setMethod] = useState(null);

  useEffect(() => { settingsApi.company().then(setCompany); }, []);

  const saveCompany = async () => {
    try { setCompany(await settingsApi.updateCompany({ ...company, ticketWidthMm: Number(company.ticketWidthMm) })); toast('Paramètres enregistrés'); }
    catch (e) { toast(errorMessage(e), 'error'); }
  };
  const saveMethod = async () => {
    try {
      if (method.id) await paymentsApi.updateMethod(method.id, method); else await paymentsApi.createMethod(method);
      toast('Mode de paiement enregistré');
      setMethod(null);
      methods.reload();
    } catch (e) { toast(errorMessage(e), 'error'); }
  };
  const toggleMethod = async (m) => {
    try { await paymentsApi.setMethodStatus(m.id, !m.active); methods.reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  if (!company) return <div className="empty">Chargement…</div>;
  return (
    <>
      <div className="page-header"><h1>Paramètres</h1></div>
      <div className="grid grid-2">
        <div className="card">
          <h2>Entreprise et ticket de caisse</h2>
          <div className="form-grid">
            {COMPANY_FIELDS.map(([k, l]) => (
              <div className="field" key={k}><label htmlFor={`co-${k}`}>{l}</label>
                <input id={`co-${k}`} value={company[k] || ''} onChange={(e) => setCompany({ ...company, [k]: e.target.value })} /></div>
            ))}
            <div className="field"><label htmlFor="co-w">Largeur du papier (imprimante ticket)</label>
              <select id="co-w" value={company.ticketWidthMm} onChange={(e) => setCompany({ ...company, ticketWidthMm: Number(e.target.value) })}>
                <option value={80}>80 mm</option><option value={58}>58 mm</option></select></div>
            <div className="field"><label htmlFor="co-res">Réservation du stock d'une commande (minutes)</label>
              <input id="co-res" type="number" min="5" max="1440" value={company.reservationMinutes ?? 30}
                onChange={(e) => setCompany({ ...company, reservationMinutes: Number(e.target.value) })} />
              <small className="muted">Durée pendant laquelle une commande transmise à la caisse bloque le stock.</small></div>
          </div>
          <button className="btn mt" disabled={!company.name?.trim()} onClick={saveCompany}>Enregistrer</button>
        </div>
        <div className="card">
          <h2>Aperçu du ticket</h2>
          <div className="ticket-preview"><Ticket data={{ ...SAMPLE, company }} /></div>
        </div>
      </div>
      <div className="card mt">
        <div className="page-header" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Modes de paiement</h2>
          <button className="btn btn-secondary" onClick={() => setMethod({ code: '', name: '', type: 'MOBILE_MONEY' })}>＋ Ajouter</button>
        </div>
        <table>
          <thead><tr><th>Code</th><th>Nom</th><th>Type</th><th>Statut</th><th /></tr></thead>
          <tbody>{methods.data?.map((m) => (
            <tr key={m.id}><td>{m.code}</td><td>{m.name}</td><td>{label(m.type)}</td>
              <td>{m.active ? <Badge kind="ok" text="Actif" /> : <Badge kind="neutral" text="Inactif" />}</td>
              <td className="actions"><button className="btn btn-secondary btn-sm" onClick={() => setMethod(m)}>Modifier</button>{' '}
                <button className="btn btn-secondary btn-sm" onClick={() => toggleMethod(m)}>{m.active ? 'Désactiver' : 'Activer'}</button></td></tr>
          ))}</tbody>
        </table>
      </div>
      {method && (
        <Modal title={method.id ? 'Modifier le mode de paiement' : 'Nouveau mode de paiement'} onClose={() => setMethod(null)}
          footer={<><button className="btn btn-secondary" onClick={() => setMethod(null)}>Annuler</button>
            <button className="btn" disabled={!method.code || !method.name} onClick={saveMethod}>Enregistrer</button></>}>
          <div className="form-grid">
            <div className="field"><label htmlFor="m-c">Code (MAJUSCULES)</label>
              <input id="m-c" value={method.code} onChange={(e) => setMethod({ ...method, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })} /></div>
            <div className="field"><label htmlFor="m-n">Nom</label><input id="m-n" value={method.name} onChange={(e) => setMethod({ ...method, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="m-t">Type</label>
              <select id="m-t" value={method.type} onChange={(e) => setMethod({ ...method, type: e.target.value })}>
                {['ESPECES', 'MOBILE_MONEY', 'BANQUE', 'AUTRE'].map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></div>
          </div>
        </Modal>
      )}
    </>
  );
}
