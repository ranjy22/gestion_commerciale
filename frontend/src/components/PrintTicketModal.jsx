import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Modal from './Modal';
import Ticket from './Ticket';
import { errorMessage } from '../services/api';
import { invoicesApi, paymentsApi } from '../services/endpoints';
import { useToast } from '../contexts/ToastContext';

/**
 * Aperçu et impression d'un ticket (facture ou reçu).
 * L'impression passe par la boîte d'impression du navigateur : sélectionner l'imprimante
 * thermique (installée comme imprimante Windows). La hauteur de page est calculée à partir
 * du ticket pour obtenir une seule bande continue, sans saut de page.
 *
 * Facture : le navigateur ne dit pas si l'impression a réussi ou a été annulée. Après chaque
 * impression, le caissier confirme que le ticket est bien sorti ; seule une impression confirmée
 * est comptée (les suivantes portent alors la mention DUPLICATA). Une impression ratée peut être
 * relancée à l'identique, sans devenir un duplicata. Fermer sans répondre vaut confirmation.
 * À la caisse (autoPrint), la confirmation ferme aussi la fenêtre pour enchaîner sur le client suivant.
 */
export default function PrintTicketModal({ invoiceId, paymentId, autoPrint, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [awaiting, setAwaiting] = useState(false); // impression lancée, sortie du ticket non confirmée
  const [printed, setPrinted] = useState(null); // dernière impression confirmée : 'original' ou 'duplicata'
  const [busy, setBusy] = useState(false);
  const [printTick, setPrintTick] = useState(0); // incrémenté pour imprimer après le rendu des données
  const printRef = useRef(null);
  const toast = useToast();
  const kind = invoiceId ? 'invoice' : 'receipt';

  useEffect(() => {
    const load = invoiceId ? invoicesApi.ticket(invoiceId) : paymentsApi.receipt(paymentId);
    load.then(setData).catch((e) => setError(errorMessage(e)));
  }, [invoiceId, paymentId]);

  const doPrint = () => {
    const el = printRef.current?.querySelector('.ticket');
    if (!el) return;
    const widthMm = data.company?.ticketWidthMm === 58 ? 58 : 80;
    const heightMm = Math.ceil((el.scrollHeight * 25.4) / 96) + 8;
    const style = document.createElement('style');
    style.id = 'ticket-page-style';
    style.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
    document.head.appendChild(style);
    window.print();
    style.remove();
    if (invoiceId) setAwaiting(true);
  };

  // L'impression part après le rendu, pour imprimer le ticket à jour (mention DUPLICATA comprise)
  useEffect(() => {
    if (printTick) doPrint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printTick]);

  useEffect(() => {
    if (autoPrint && data) {
      const t = setTimeout(() => setPrintTick((n) => n + 1), 150);
      return () => clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrint, !!data]);

  /** Nouvelle impression : après une impression confirmée, le ticket est rechargé avec la mention DUPLICATA. */
  const requestPrint = async () => {
    if (invoiceId && printed) {
      try {
        setData(await invoicesApi.ticket(invoiceId));
        setPrinted(null);
      } catch (e) { toast(errorMessage(e), 'error'); return; }
    }
    setPrintTick((n) => n + 1);
  };

  const confirmPrinted = async () => {
    setBusy(true);
    try {
      await invoicesApi.printed(invoiceId);
      // À la caisse (impression automatique), on passe directement au client suivant
      if (autoPrint) { onClose(); return; }
      setAwaiting(false);
      setPrinted(data.duplicate ? 'duplicata' : 'original');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally { setBusy(false); }
  };

  const close = async () => {
    if (awaiting) {
      try { await invoicesApi.printed(invoiceId); } catch { /* le compteur n'est qu'indicatif */ }
    }
    onClose();
  };

  const what = data?.duplicate ? 'le duplicata' : "l'original";

  return (
    <>
      <Modal title={kind === 'invoice' ? 'Ticket de facture' : 'Reçu de paiement'} onClose={close}
        footer={<>
          <button className="btn btn-secondary" disabled={busy} onClick={close}>Fermer</button>
          {!awaiting && (
            <button className="btn" disabled={!data || busy} onClick={requestPrint}>
              🖨 {printed ? 'Réimprimer (DUPLICATA)' : 'Imprimer le ticket'}
            </button>
          )}
        </>}>
        {error && <div className="alert alert-error">{error}</div>}
        {awaiting && (
          <div className="alert alert-warn print-check" role="status">
            <strong>Le ticket est-il bien sorti de l'imprimante ?</strong>
            <div className="flex mt-sm" style={{ flexWrap: 'wrap' }}>
              <button className="btn btn-success btn-sm" disabled={busy} onClick={confirmPrinted}>✓ Oui, ticket imprimé</button>
              <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setPrintTick((n) => n + 1)}>
                ↻ Non, réimprimer {what}
              </button>
            </div>
            <small>Fermer sans répondre revient à confirmer l'impression.</small>
          </div>
        )}
        {printed && (
          <div className="alert alert-ok" role="status">
            ✓ {printed === 'original' ? 'Original imprimé' : 'Duplicata imprimé'}. Une nouvelle impression portera la mention DUPLICATA.
          </div>
        )}
        {!data && !error && <div className="empty">Chargement…</div>}
        {data && <div className="ticket-preview"><Ticket data={data} kind={kind} /></div>}
      </Modal>
      {data && createPortal(<div id="print-root" ref={printRef}><Ticket data={data} kind={kind} /></div>, document.body)}
    </>
  );
}
