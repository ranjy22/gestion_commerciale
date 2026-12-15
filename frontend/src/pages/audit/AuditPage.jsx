import { useState } from 'react';
import { useAsync } from '../../hooks/useAsync';
import { auditApi, usersApi } from '../../services/endpoints';
import { dateTime, PAGE_SIZE } from '../../utils/format';
import Loader from '../../components/Loader';
import Pagination from '../../components/Pagination';

const ENTITIES = ['SALE', 'PURCHASE', 'PRODUCT', 'PAYMENT', 'INVOICE', 'CUSTOMER', 'SUPPLIER', 'USER', 'STOCK', 'CATEGORY', 'COMPANY_SETTINGS', 'PAYMENT_METHOD'];

export default function AuditPage() {
  const [f, setF] = useState({ userId: '', entityType: '', from: '', to: '', page: 0 });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, page: k === 'page' ? v : 0 }));
  const users = useAsync(() => usersApi.list(), []);
  const { data, loading, error } = useAsync(() => auditApi.search({ ...f, size: PAGE_SIZE }), [f.userId, f.entityType, f.from, f.to, f.page]);

  return (
    <>
      <div className="page-header"><h1>Journal d'activité</h1></div>
      <div className="card">
        <div className="filters">
          <div className="field"><label htmlFor="j1">Utilisateur</label>
            <select id="j1" value={f.userId} onChange={(e) => set('userId', e.target.value)}>
              <option value="">Tous</option>{users.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></div>
          <div className="field"><label htmlFor="j2">Objet</label>
            <select id="j2" value={f.entityType} onChange={(e) => set('entityType', e.target.value)}>
              <option value="">Tous</option>{ENTITIES.map((e) => <option key={e} value={e}>{e}</option>)}</select></div>
          <div className="field"><label htmlFor="j3">Du</label><input id="j3" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></div>
          <div className="field"><label htmlFor="j4">Au</label><input id="j4" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></div>
        </div>
        <Loader loading={loading && !data} error={error}>
          <table>
            <thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Objet</th><th>Détails</th><th>IP</th></tr></thead>
            <tbody>
              {data?.content.length === 0 && <tr><td colSpan={6} className="empty">Aucune entrée</td></tr>}
              {data?.content.map((a) => (
                <tr key={a.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{dateTime(a.createdAt)}</td><td>{a.username}</td>
                  <td><strong>{a.action.replaceAll('_', ' ').toLowerCase()}</strong></td>
                  <td>{a.entityType}{a.entityId && ` #${a.entityId}`}</td><td>{a.details}</td><td className="muted">{a.ipAddress}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={data} onChange={(p) => set('page', p)} />
        </Loader>
      </div>
    </>
  );
}
