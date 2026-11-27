import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import { ALL_PERMISSIONS, type StaffMember } from '@shared/index';

export default function StaffAdmin() {
  const { t } = useTranslation();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [editing, setEditing] = useState<{ uid: string; permissions: string[]; active: boolean } | null>(null);
  const [newUid, setNewUid] = useState('');

  const load = () =>
    getDocs(collection(db, 'staff')).then((s) =>
      setStaff(s.docs.map((d) => ({ uid: d.id, ...d.data() }) as StaffMember)));
  useEffect(() => { void load(); }, []);

  const save = async () => {
    if (!editing) return;
    await api.setStaffPermissions(editing);
    setEditing(null);
    load();
  };

  const toggle = (perm: string) => {
    if (!editing) return;
    const has = editing.permissions.includes(perm);
    setEditing({
      ...editing,
      permissions: has
        ? editing.permissions.filter((p) => p !== perm)
        : [...editing.permissions, perm],
    });
  };

  return (
    <div className="stack">
      <h2>{t('admin.staff')}</h2>
      <table>
        <thead><tr><th>{t('checkout.name')}</th><th>{t('admin.email')}</th><th>{t('admin.permissions')}</th><th>{t('admin.active')}</th><th></th></tr></thead>
        <tbody>
          {staff.map((s) => (
            <tr key={s.uid}>
              <td>{s.displayName}</td>
              <td className="small">{s.email}</td>
              <td className="small">{s.permissions.includes('owner' as never) ? 'owner' : s.permissions.length}</td>
              <td>{s.active ? '✓' : '—'}</td>
              <td>
                {!s.permissions.includes('owner' as never) && (
                  <button className="btn-ghost" onClick={() => setEditing({ uid: s.uid, permissions: [...s.permissions], active: s.active })}>
                    {t('common.edit')}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="card row">
        <input placeholder={t('admin.uid_ph')} value={newUid} onChange={(e) => setNewUid(e.target.value)} style={{ maxWidth: 320 }} />
        <button className="btn-secondary" disabled={!newUid} onClick={() => setEditing({ uid: newUid, permissions: [], active: true })}>
          + {t('common.add')}
        </button>
      </div>

      {editing && (
        <div className="card stack">
          <h3>uid: {editing.uid}</h3>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {ALL_PERMISSIONS.map((p) => (
              <label key={p} className="row" style={{ gap: '0.4rem' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={editing.permissions.includes(p)} onChange={() => toggle(p)} />
                <span className="small">{p}</span>
              </label>
            ))}
          </div>
          <label className="row" style={{ gap: '0.4rem' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
            {t('admin.active')}
          </label>
          <div className="row">
            <button className="btn-primary" onClick={save}>{t('common.save')}</button>
            <button className="btn-ghost" onClick={() => setEditing(null)}>{t('common.cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
