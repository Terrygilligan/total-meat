import { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import type { UserProfile } from '@shared/index';

export default function CustomersAdmin() {
  const { t } = useTranslation();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [adj, setAdj] = useState<{ uid: string; delta: string; reason: string } | null>(null);

  useEffect(() => {
    getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'))).then((s) =>
      setUsers(s.docs.map((d) => ({ uid: d.id, ...d.data() }) as UserProfile)));
  }, []);

  const adjust = async () => {
    if (!adj) return;
    await api.adjustLoyalty({ targetUid: adj.uid, delta: parseInt(adj.delta, 10), reason: adj.reason });
    setAdj(null);
  };

  // GDPR Art. 17 — off-app requests (phone/email) handled by staff here.
  const erase = async (u: UserProfile) => {
    if (!window.confirm(t('admin.erase_confirm', { name: u.displayName }))) return;
    try {
      await api.deleteAccount({ uid: u.uid });
      setUsers((list) => list.filter((x) => x.uid !== u.uid));
    } catch (e) {
      window.alert((e as Error).message);
    }
  };

  return (
    <div className="stack">
      <h2>{t('admin.customers')}</h2>
      <table>
        <thead><tr><th>{t('checkout.name')}</th><th>{t('checkout.phone')}</th><th>{t('profile.loyalty')}</th><th></th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.uid}>
              <td>{u.displayName}</td>
              <td className="small">{u.phone}{u.phoneVerified && ' ✓'}</td>
              <td>{u.loyaltyPoints}</td>
              <td>
                <button className="btn-ghost" onClick={() => setAdj({ uid: u.uid, delta: '0', reason: '' })}>±</button>
                <button className="btn-danger" onClick={() => erase(u)}>{t('admin.erase_customer')}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {adj && (
        <div className="card row">
          <input type="number" value={adj.delta} onChange={(e) => setAdj({ ...adj, delta: e.target.value })} style={{ maxWidth: 100 }} />
          <input placeholder={t('admin.reason')} value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} />
          <button className="btn-primary" onClick={adjust}>{t('common.save')}</button>
          <button className="btn-ghost" onClick={() => setAdj(null)}>{t('common.cancel')}</button>
        </div>
      )}
    </div>
  );
}
