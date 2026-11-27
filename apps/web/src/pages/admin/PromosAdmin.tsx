import { useEffect, useState } from 'react';
import { doc, getDoc, getDocs, collection } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import type { LoyaltyRules } from '@shared/index';

interface PromoRow { id: string; code: string; kind: string; value: number; usedCount: number; active: boolean; }

export default function PromosAdmin() {
  const { t } = useTranslation();
  const [promos, setPromos] = useState<PromoRow[]>([]);
  const [form, setForm] = useState({ code: '', kind: 'percent', value: 10, minOrderValue: 0 });
  const [rules, setRules] = useState<LoyaltyRules>({ earnPerEuro: 1, pointValueEur: 0.05, minRedeemPoints: 100, enabled: true });

  const load = () =>
    getDocs(collection(db, 'promos')).then((s) =>
      setPromos(s.docs.map((d) => ({ id: d.id, ...d.data() }) as PromoRow)));
  useEffect(() => {
    load();
    getDoc(doc(db, 'loyaltyRules', 'main')).then((s) => {
      if (s.exists()) setRules(s.data() as LoyaltyRules);
    });
  }, []);

  const savePromo = async () => {
    await api.upsertPromo({ ...form, active: true });
    setForm({ code: '', kind: 'percent', value: 10, minOrderValue: 0 });
    load();
  };

  return (
    <div className="stack">
      <h2>{t('admin.promos')}</h2>
      <div className="card stack">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input placeholder={t('admin.code')} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} style={{ maxWidth: 140 }} />
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} style={{ maxWidth: 150 }}>
            <option value="percent">{t('admin.percent')}</option>
            <option value="fixed">{t('admin.fixed')}</option>
            <option value="free_delivery">{t('admin.free_delivery')}</option>
          </select>
          <input type="number" value={form.value} onChange={(e) => setForm({ ...form, value: +e.target.value })} style={{ maxWidth: 90 }} />
          <input type="number" placeholder={t('admin.min_ph')} value={form.minOrderValue} onChange={(e) => setForm({ ...form, minOrderValue: +e.target.value })} style={{ maxWidth: 90 }} />
          <button className="btn-primary" onClick={savePromo} disabled={form.code.length < 3}>+ {t('common.add')}</button>
        </div>
        <table>
          <thead><tr><th>{t('admin.code')}</th><th>{t('admin.kind')}</th><th>{t('admin.value')}</th><th>{t('admin.used')}</th><th>{t('admin.active')}</th><th></th></tr></thead>
          <tbody>
            {promos.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.code}</strong></td><td>{p.kind}</td><td>{p.value}</td><td>{p.usedCount}</td>
                <td>{p.active ? '✓' : '—'}</td>
                <td>{p.active && <button className="btn-ghost" onClick={async () => { await api.deletePromo({ id: p.id }); load(); }}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card stack">
        <h3>{t('admin.loyalty')}</h3>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label>{t('admin.points_per_eur')} <input type="number" value={rules.earnPerEuro} onChange={(e) => setRules({ ...rules, earnPerEuro: +e.target.value })} style={{ maxWidth: 80 }} /></label>
          <label>{t('admin.eur_per_point')} <input type="number" step="0.01" value={rules.pointValueEur} onChange={(e) => setRules({ ...rules, pointValueEur: +e.target.value })} style={{ maxWidth: 80 }} /></label>
          <label>{t('admin.min_redeem')} <input type="number" value={rules.minRedeemPoints} onChange={(e) => setRules({ ...rules, minRedeemPoints: +e.target.value })} style={{ maxWidth: 90 }} /></label>
          <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={rules.enabled} onChange={(e) => setRules({ ...rules, enabled: e.target.checked })} /> {t('admin.enabled')}</label>
          <button className="btn-primary" onClick={async () => { await api.updateLoyaltyRules(rules as unknown as Record<string, unknown>); }}>{t('common.save')}</button>
        </div>
      </div>
    </div>
  );
}
