import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import type { Order } from '@shared/index';
import StatusChip from '../components/StatusChip';
import { eur, fmtDate } from '../lib/format';

export default function MyOrdersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    getDocs(
      query(
        collection(db, 'orders'),
        where('customer.uid', '==', user.uid),
        orderBy('placedAt', 'desc'),
      ),
    ).then((snap) => {
      setOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Order));
      setLoading(false);
    });
  }, [user]);

  if (loading) return <p className="muted">{t('common.loading')}</p>;

  return (
    <div className="stack mt-2">
      <h2>{t('profile.order_history')}</h2>
      {orders.map((o) => (
        <Link to={`/orders/${o.id}`} key={o.id} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="row-between">
            <div>
              <strong>{t('order.number', { num: o.orderNumber })}</strong>
              <span className="muted small"> · {fmtDate(o.placedAt)} · {o.delivery.slotLabel}</span>
            </div>
            <div className="row">
              <strong>{eur(o.totals.totalActual ?? o.totals.totalEstimate)}</strong>
              <StatusChip status={o.status} />
            </div>
          </div>
        </Link>
      ))}
      {orders.length === 0 && <p className="muted">{t('cart.empty')}</p>}
    </div>
  );
}
