import { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import type { DeliverySlot, DeliveryZone, Order, PickupPoint } from '@shared/index';
import { eur } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';

const emptyPp = { nameBg: '', nameEn: '', address: '', locality: '', lat: 0, lng: 0, hoursBg: '', hoursEn: '', phone: '' };
const emptyZone = { name: '', localities: '', postalCodes: '', deliveryFee: 0, minOrderValue: 0, pickupPointId: '' };

export default function DeliveryAdmin() {
  const { t } = useTranslation();
  const { staff } = useAuth();
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [ppForm, setPpForm] = useState(emptyPp);
  const [zoneForm, setZoneForm] = useState(emptyZone);
  const [gen, setGen] = useState({ days: 7, windows: '10:00-14:00,16:00-20:00', capacity: 8, cutoffHour: 7, includePickup: false });
  const [manifestSlotId, setManifestSlotId] = useState('');
  const [manifestOrders, setManifestOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState('');

  const load = () => {
    getDocs(query(collection(db, 'deliveryZones'), orderBy('sortOrder'))).then((s) =>
      setZones(s.docs.map((d) => ({ id: d.id, ...d.data() }) as DeliveryZone)));
    getDocs(query(collection(db, 'deliverySlots'), orderBy('date'))).then((s) =>
      setSlots(s.docs.map((d) => ({ id: d.id, ...d.data() }) as DeliverySlot)));
    getDocs(query(collection(db, 'pickupPoints'), orderBy('sortOrder'))).then((s) =>
      setPickupPoints(s.docs.map((d) => ({ id: d.id, ...d.data() }) as PickupPoint)));
  };
  useEffect(load, []);

  const savePickupPoint = async () => {
    setError('');
    try {
      await api.upsertPickupPoint({
        name: { bg: ppForm.nameBg, en: ppForm.nameEn || ppForm.nameBg },
        address: ppForm.address,
        locality: ppForm.locality,
        lat: ppForm.lat,
        lng: ppForm.lng,
        ...(ppForm.hoursBg || ppForm.hoursEn
          ? { hours: { bg: ppForm.hoursBg, en: ppForm.hoursEn || ppForm.hoursBg } }
          : {}),
        ...(ppForm.phone ? { phone: ppForm.phone } : {}),
        active: true,
        sortOrder: pickupPoints.length,
      });
      setPpForm(emptyPp);
      load();
    } catch (e) { setError((e as Error).message); }
  };

  const saveZone = async () => {
    setError('');
    try {
      await api.upsertZone({
        name: zoneForm.name,
        localities: zoneForm.localities.split(',').map((s) => s.trim()).filter(Boolean),
        postalCodes: zoneForm.postalCodes.split(',').map((s) => s.trim()).filter(Boolean),
        deliveryFee: zoneForm.deliveryFee,
        minOrderValue: zoneForm.minOrderValue,
        daysOfWeek: [],
        pickupPointId: zoneForm.pickupPointId || null,
        active: true,
        sortOrder: zones.length,
      });
      setZoneForm(emptyZone);
      load();
    } catch (e) { setError((e as Error).message); }
  };

  const setZoneStore = async (z: DeliveryZone, pickupPointId: string) => {
    setError('');
    try {
      await api.upsertZone({
        id: z.id,
        name: z.name,
        localities: z.localities,
        postalCodes: z.postalCodes ?? [],
        deliveryFee: z.deliveryFee,
        minOrderValue: z.minOrderValue,
        daysOfWeek: z.daysOfWeek,
        pickupPointId: pickupPointId || null,
        active: z.active,
        sortOrder: z.sortOrder,
      });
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
        ...(gen.includePickup && pickupPoints.length
          ? { pickupPointIds: pickupPoints.map((p) => p.id) }
          : {}),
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
          <thead><tr><th>{t('admin.name')}</th><th>{t('admin.localities')}</th><th>{t('admin.fee')}</th><th>{t('admin.min')}</th><th>{t('admin.store')}</th></tr></thead>
          <tbody>
            {zones.map((z) => (
              <tr key={z.id}><td>{z.name}</td><td className="small">{z.localities.join(', ')}</td>
                <td>{eur(z.deliveryFee)}</td><td>{eur(z.minOrderValue)}</td>
                <td>
                  <select value={z.pickupPointId ?? ''} onChange={(e) => setZoneStore(z, e.target.value)} style={{ maxWidth: 180 }}>
                    <option value="">{t('admin.store_none')}</option>
                    {pickupPoints.map((p) => (
                      <option key={p.id} value={p.id}>{p.name.bg}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input placeholder={t('admin.zone_name')} value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} style={{ maxWidth: 160 }} />
          <input placeholder={t('admin.localities_ph')} value={zoneForm.localities} onChange={(e) => setZoneForm({ ...zoneForm, localities: e.target.value })} style={{ minWidth: 260 }} />
          <input placeholder={t('admin.postalcodes_ph')} value={zoneForm.postalCodes} onChange={(e) => setZoneForm({ ...zoneForm, postalCodes: e.target.value })} style={{ maxWidth: 170 }} />
          <input type="number" step="0.5" placeholder={t('admin.fee_ph')} value={zoneForm.deliveryFee} onChange={(e) => setZoneForm({ ...zoneForm, deliveryFee: +e.target.value })} style={{ maxWidth: 90 }} />
          <input type="number" step="1" placeholder={t('admin.min_ph')} value={zoneForm.minOrderValue} onChange={(e) => setZoneForm({ ...zoneForm, minOrderValue: +e.target.value })} style={{ maxWidth: 90 }} />
          <select
            title={t('admin.fulfilling_store')}
            value={zoneForm.pickupPointId}
            onChange={(e) => setZoneForm({ ...zoneForm, pickupPointId: e.target.value })}
            style={{ maxWidth: 180 }}
          >
            <option value="">{t('admin.fulfilling_store')}: {t('admin.store_none')}</option>
            {pickupPoints.map((p) => (
              <option key={p.id} value={p.id}>{p.name.bg}</option>
            ))}
          </select>
          <button className="btn-primary" onClick={saveZone}>+ {t('common.add')}</button>
        </div>
      </div>

      <div className="card stack">
        <h3>{t('admin.pickup_points')}</h3>
        <table>
          <thead><tr><th>{t('admin.name')}</th><th>{t('checkout.locality')}</th><th>{t('admin.address')}</th><th>{t('checkout.phone')}</th><th></th></tr></thead>
          <tbody>
            {pickupPoints.map((p) => (
              <tr key={p.id}>
                <td>{p.name.bg}</td><td className="small">{p.locality}</td><td className="small">{p.address}</td>
                <td className="small">{p.phone ?? '—'}</td>
                <td>{p.active && <button className="btn-ghost" onClick={async () => { await api.deletePickupPoint({ id: p.id }); load(); }}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input placeholder={t('admin.name_ph')} value={ppForm.nameBg} onChange={(e) => setPpForm({ ...ppForm, nameBg: e.target.value })} style={{ maxWidth: 160 }} />
          <input placeholder={t('admin.locality_ph')} value={ppForm.locality} onChange={(e) => setPpForm({ ...ppForm, locality: e.target.value })} style={{ maxWidth: 120 }} />
          <input placeholder={t('admin.address_ph')} value={ppForm.address} onChange={(e) => setPpForm({ ...ppForm, address: e.target.value })} style={{ minWidth: 220 }} />
          <input type="number" step="0.0001" placeholder="lat" value={ppForm.lat || ''} onChange={(e) => setPpForm({ ...ppForm, lat: +e.target.value })} style={{ maxWidth: 90 }} />
          <input type="number" step="0.0001" placeholder="lng" value={ppForm.lng || ''} onChange={(e) => setPpForm({ ...ppForm, lng: +e.target.value })} style={{ maxWidth: 90 }} />
          <input placeholder={t('admin.hours_ph')} value={ppForm.hoursBg} onChange={(e) => setPpForm({ ...ppForm, hoursBg: e.target.value })} style={{ maxWidth: 160 }} />
          <input placeholder={t('checkout.phone')} value={ppForm.phone} onChange={(e) => setPpForm({ ...ppForm, phone: e.target.value })} style={{ maxWidth: 140 }} />
          <button className="btn-primary" disabled={!ppForm.nameBg || !ppForm.address || !ppForm.lat} onClick={savePickupPoint}>+ {t('common.add')}</button>
        </div>
      </div>

      <div className="card stack">
        <h3>{t('admin.slots')}</h3>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label>{t('admin.days')} <input type="number" min="1" max="14" value={gen.days} onChange={(e) => setGen({ ...gen, days: +e.target.value })} style={{ maxWidth: 70 }} /></label>
          <label>{t('admin.windows')} <input value={gen.windows} onChange={(e) => setGen({ ...gen, windows: e.target.value })} style={{ minWidth: 220 }} /></label>
          <label>{t('admin.cap')} <input type="number" min="1" value={gen.capacity} onChange={(e) => setGen({ ...gen, capacity: +e.target.value })} style={{ maxWidth: 70 }} /></label>
          <label>{t('admin.cutoff')} <input type="number" min="0" max="23" value={gen.cutoffHour} onChange={(e) => setGen({ ...gen, cutoffHour: +e.target.value })} style={{ maxWidth: 70 }} /></label>
          {pickupPoints.length > 0 && (
            <label><input type="checkbox" checked={gen.includePickup} onChange={(e) => setGen({ ...gen, includePickup: e.target.checked })} /> {t('admin.include_pickup')}</label>
          )}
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

      <div className="card stack no-print">
        <h3>{t('admin.manifest')}</h3>
        <div className="row">
          <select
            value={manifestSlotId}
            onChange={async (e) => {
              const id = e.target.value;
              setManifestSlotId(id);
              if (!id) { setManifestOrders(null); return; }
              // Scoped staff must query by storeId (rules) — slotId filtered client-side.
              const storeIds = staff?.storeIds ?? [];
              const s = await getDocs(
                storeIds.length
                  ? query(collection(db, 'orders'), where('storeId', 'in', storeIds))
                  : query(collection(db, 'orders'), where('delivery.slotId', '==', id)),
              );
              setManifestOrders(
                s.docs
                  .map((d) => ({ id: d.id, ...d.data() }) as Order)
                  .filter((o) => o.delivery.slotId === id && !['cancelled'].includes(o.status))
                  .sort((a, b) => a.orderNumber - b.orderNumber),
              );
            }}
            style={{ minWidth: 220 }}
          >
            <option value="">{t('admin.manifest_pick')}</option>
            {slots
              .filter((s) => s.active && s.date >= new Date().toISOString().slice(0, 10))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.date} · {s.windowLabel} ({s.booked})
                </option>
              ))}
          </select>
          {manifestOrders && (
            <button className="btn-secondary" onClick={() => window.print()}>
              {t('admin.print')}
            </button>
          )}
        </div>
      </div>

      {manifestOrders && (
        <div className="card stack manifest-area">
          <h3>
            {t('admin.manifest')} — {slots.find((s) => s.id === manifestSlotId)?.date}{' '}
            {slots.find((s) => s.id === manifestSlotId)?.windowLabel}
          </h3>
          {manifestOrders.length === 0 && <p className="muted">{t('admin.manifest_empty')}</p>}
          {manifestOrders.map((o) => (
            <div className="manifest-order" key={o.id}>
              <div className="row-between">
                <b>#{o.orderNumber} — {o.customer.displayName}</b>
                <b>{o.delivery.type === 'pickup' ? t('order.method_pickup') : t('order.method_delivery')}</b>
              </div>
              <div className="small muted">
                {o.customer.phone}
                {o.delivery.type === 'pickup' && o.delivery.pickupPoint
                  ? ` · ${o.delivery.pickupPoint.name} — ${o.delivery.pickupPoint.address}, ${o.delivery.pickupPoint.locality}`
                  : ` · ${o.delivery.address?.street ?? ''}, ${o.delivery.address?.locality ?? ''}`}
              </div>
              <table>
                <tbody>
                  {o.items.map((i) => (
                    <tr key={i.productId}>
                      <td>
                        {i.productName}
                        {i.note && <div className="muted small">↳ {i.note}</div>}
                      </td>
                      <td className="small" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {i.requestedQty}{i.unit === 'kg' ? ' kg' : ' pc'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="row-between small">
                <span className="muted">{t('order.est_total')}</span>
                <span>{eur(o.totals.totalEstimate)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
