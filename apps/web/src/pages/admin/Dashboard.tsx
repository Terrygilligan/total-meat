import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import type { Order, DeliverySlot } from '@shared/index';
import StatusChip from '../../components/StatusChip';
import { eur } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';

export default function Dashboard() {
  const { t } = useTranslation();
  const { staff } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    // Scoped staff must query by storeId (rules) — slotDate filtered client-side.
    const storeIds = staff?.storeIds ?? [];
    const ordersQ = storeIds.length
      ? query(collection(db, 'orders'), where('storeId', 'in', storeIds))
      : query(collection(db, 'orders'), where('delivery.slotDate', '==', today));
    getDocs(ordersQ).then((s) =>
      setOrders(
        s.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Order)
          .filter((o) => o.delivery.slotDate === today),
      ),
    );
    getDocs(
      query(collection(db, 'deliverySlots'), where('date', '==', today), where('active', '==', true)),
    ).then((s) => setSlots(s.docs.map((d) => ({ id: d.id, ...d.data() }) as DeliverySlot)));
  }, []);

  const active = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status));
  const revenue = orders.reduce((s, o) => s + (o.totals.totalActual ?? o.totals.totalEstimate), 0);
  const capacity = slots.reduce((s, x) => s + x.capacity, 0);
  const booked = slots.reduce((s, x) => s + x.booked, 0);

  return (
    <div className="stack">
      <h2>{t('admin.dashboard')}</h2>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="card"><div className="muted small">{t('admin.today_orders')}</div>
          <div style={{ fontSize: '2rem', fontWeight: 800 }}>{active.length}</div></div>
        <div className="card"><div className="muted small">{t('admin.revenue_est')}</div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--accent-ember)' }}>{eur(revenue)}</div></div>
        <div className="card"><div className="muted small">{t('admin.slots_fill')}</div>
          <div style={{ fontSize: '2rem', fontWeight: 800 }}>{booked}/{capacity}</div></div>
      </div>
      <h3>{t('admin.orders')}</h3>
      <table>
        <thead><tr><th>#</th><th>{t('checkout.name')}</th><th>{t('admin.slots')}</th><th>{t('order.est_total')}</th><th></th></tr></thead>
        <tbody>
          {active.map((o) => (
            <tr key={o.id}>
              <td><Link to={`/admin/orders?focus=${o.id}`}>#{o.orderNumber}</Link></td>
              <td>{o.customer.displayName}</td>
              <td>{o.delivery.slotLabel}</td>
              <td>{eur(o.totals.totalActual ?? o.totals.totalEstimate)}</td>
              <td><StatusChip status={o.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
