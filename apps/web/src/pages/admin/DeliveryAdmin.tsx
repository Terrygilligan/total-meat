import { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import type { DeliverySlot, DeliveryZone } from '@shared/index';
import { eur } from '../../lib/format';

export default function DeliveryAdmin() {
  const { t } = useTranslation();
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [zoneForm, setZoneForm] = useState({ name: '', localities: '', deliveryFee: 0, minOrderValue: 0 });
  const [gen, setGen] = useState({ days: 7, windows: '10:00-14:00,16:00-20:00', capacity: 8, cutoffHour: 7 });
  const [error, setError] = useState('');

  const load = () => {
    getDocs(query(collection(db, 'deliveryZones'), orderBy('sortOrder'))).then((s) =>
      setZones(s.docs.map((d) => ({ id: d.id, ...d.data() }) as DeliveryZone)));
    getDocs(query(collection(db, 'deliverySlots'), orderBy('date'))).then((s) =>
      setSlots(s.docs.map((d) => ({ id: d.id, ...d.data() }) as DeliverySlot)));
  };
  useEffect(load, []);

  const saveZone = async () => {
    setError('');
    try {
      await api.upsertZone({
        name: zoneForm.name,
        localities: zoneForm.localities.split(',').map((s) => s.trim()).filter(Boolean),
        deliveryFee: zoneForm.deliveryFee,
        minOrderValue: zoneForm.minOrderValue,
        daysOfWeek: [],
        active: true,
        sortOrder: zones.length,
      });
      setZoneForm({ name: '', localities: '', deliveryFee: 0, minOrderValue: 0 });
      load();
    } catch (e) { setError((e as Error).message); }
  };

  const generate = async () => {
    setError('');
    try {
      const windows = gen.windows.split(',').map((w) => {
        const [start, end] = w.trim().split('-');
        return { label: `${start}–${end}`, start: start.trim(), end: end.trim() };
      });
      await api.generateSlots({
        days: gen.days,
        windows,
        zoneIds: zones.map((z) => z.id),
        capacity: gen.capacity,
        cutoffHour: gen.cutoffHour,
      });
      load();
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="stack">
      <h2>{t('admin.zones')} + {t('admin.slots')}</h2>
      {error && <div className="notice notice-err">{error}</div>}

      <div className="card stack">
        <h3>{t('admin.zones')}</h3>
        <table>
          <thead><tr><th>{t('admin.name')}</th><th>{t('admin.localities')}</th><th>{t('admin.fee')}</th><th>{t('admin.min')}</th></tr></thead>
          <tbody>
            {zones.map((z) => (
              <tr key={z.id}><td>{z.name}</td><td className="small">{z.localities.join(', ')}</td>
                <td>{eur(z.deliveryFee)}</td><td>{eur(z.minOrderValue)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input placeholder={t('admin.zone_name')} value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} style={{ maxWidth: 160 }} />
          <input placeholder={t('admin.localities_ph')} value={zoneForm.localities} onChange={(e) => setZoneForm({ ...zoneForm, localities: e.target.value })} style={{ minWidth: 260 }} />
          <input type="number" step="0.5" placeholder={t('admin.fee_ph')} value={zoneForm.deliveryFee} onChange={(e) => setZoneForm({ ...zoneForm, deliveryFee: +e.target.value })} style={{ maxWidth: 90 }} />
          <input type="number" step="1" placeholder={t('admin.min_ph')} value={zoneForm.minOrderValue} onChange={(e) => setZoneForm({ ...zoneForm, minOrderValue: +e.target.value })} style={{ maxWidth: 90 }} />
          <button className="btn-primary" onClick={saveZone}>+ {t('common.add')}</button>
        </div>
      </div>

      <div className="card stack">
        <h3>{t('admin.slots')}</h3>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label>{t('admin.days')} <input type="number" min="1" max="14" value={gen.days} onChange={(e) => setGen({ ...gen, days: +e.target.value })} style={{ maxWidth: 70 }} /></label>
          <label>{t('admin.windows')} <input value={gen.windows} onChange={(e) => setGen({ ...gen, windows: e.target.value })} style={{ minWidth: 220 }} /></label>
          <label>{t('admin.cap')} <input type="number" min="1" value={gen.capacity} onChange={(e) => setGen({ ...gen, capacity: +e.target.value })} style={{ maxWidth: 70 }} /></label>
          <label>{t('admin.cutoff')} <input type="number" min="0" max="23" value={gen.cutoffHour} onChange={(e) => setGen({ ...gen, cutoffHour: +e.target.value })} style={{ maxWidth: 70 }} /></label>
          <button className="btn-secondary" onClick={generate}>{t('admin.generate')}</button>
        </div>
        <table>
          <thead><tr><th>{t('admin.date')}</th><th>{t('admin.window')}</th><th>{t('admin.booked')}</th><th>{t('admin.active')}</th><th></th></tr></thead>
          <tbody>
            {slots.slice(0, 40).map((s) => (
              <tr key={s.id}>
                <td>{s.date}</td><td>{s.windowLabel}</td>
                <td>{s.booked}/{s.capacity}</td>
                <td>{s.active ? '✓' : '—'}</td>
                <td>{s.active && <button className="btn-ghost" onClick={async () => { await api.deleteSlot({ id: s.id }); load(); }}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
