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
 */
export default function PrintTicketModal({ invoiceId, paymentId, autoPrint, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const printRef = useRef(null);
  const toast = useToast();
  const kind = invoiceId ? 'invoice' : 'receipt';

  useEffect(() => {
    const load = invoiceId ? invoicesApi.ticket(invoiceId) : paymentsApi.receipt(paymentId);
    load.then(setData).catch((e) => setError(errorMessage(e)));
  }, [invoiceId, paymentId]);

  const print = async () => {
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
    if (invoiceId) {
      try {
        await invoicesApi.printed(invoiceId);
        // Les impressions suivantes porteront la mention DUPLICATA
        setData(await invoicesApi.ticket(invoiceId));
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    }
  };

  useEffect(() => {
    if (autoPrint && data) {
      const t = setTimeout(print, 150);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrint, !!data]);

  return (
    <>
      <Modal title={kind === 'invoice' ? 'Ticket de facture' : 'Reçu de paiement'} onClose={onClose}
        footer={<>
          <button className="btn btn-secondary" onClick={onClose}>Fermer</button>
          <button className="btn" disabled={!data} onClick={print}>🖨 Imprimer le ticket</button>
        </>}>
        {error && <div className="alert alert-error">{error}</div>}
        {!data && !error && <div className="empty">Chargement…</div>}
        {data && <div className="ticket-preview"><Ticket data={data} kind={kind} /></div>}
      </Modal>
      {data && createPortal(<div id="print-root" ref={printRef}><Ticket data={data} kind={kind} /></div>, document.body)}
    </>
  );
}
