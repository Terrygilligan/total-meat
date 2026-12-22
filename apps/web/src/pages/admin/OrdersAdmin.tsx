import { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import { ORDER_STATUS_FLOW, type Order, type OrderStatus } from '@shared/index';
import StatusChip from '../../components/StatusChip';
import { eur } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import brand from '@brand/brand.config';

const variableWeight = brand.features.variableWeight !== false;

// Fixed-price brands skip the weighing stage entirely.
const NEXT_LABEL: Partial<Record<OrderStatus, OrderStatus>> = {
  placed: 'confirmed',
  confirmed: variableWeight ? 'weighing' : 'packed',
  packed: 'out_for_delivery',
  out_for_delivery: 'delivered',
};

export default function OrdersAdmin() {
  const { t } = useTranslation();
  const { hasPerm, staff } = useAuth();
  // Store-scoped staff must include a storeId filter — rules deny unscoped lists.
  const storeIds = staff?.storeIds ?? [];
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<string>('active');
  const [params] = useSearchParams();
  const focusId = params.get('focus');
  const [expanded, setExpanded] = useState<string | null>(focusId);
  const [error, setError] = useState('');

  const load = () =>
    getDocs(
      storeIds.length
        ? query(
            collection(db, 'orders'),
            where('storeId', 'in', storeIds),
            orderBy('placedAt', 'desc'),
          )
        : query(collection(db, 'orders'), orderBy('placedAt', 'desc')),
    ).then((s) => setOrders(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Order)));
  useEffect(() => { load(); }, []);

  const shown = orders.filter((o) =>
    filter === 'all' ? true : filter === 'active'
      ? !['delivered', 'cancelled', 'failed_delivery', 'returned'].includes(o.status)
      : o.status === filter,
  );

  const advance = async (o: Order, to: OrderStatus) => {
    setError('');
    try {
      await api.advanceStatus({ orderId: o.id, to });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="stack">
      <div className="row-between">
        <h2>{t('admin.orders')}</h2>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 200 }}>
          <option value="active">{t('admin.today_orders')}</option>
          <option value="all">{t('catalog.all')}</option>
          {Object.keys(ORDER_STATUS_FLOW).map((s) => (
            <option key={s} value={s}>{t(`order.status.${s}`)}</option>
          ))}
        </select>
      </div>
      {error && <div className="notice notice-err">{error}</div>}
      <table>
        <thead>
          <tr><th>#</th><th>{t('checkout.name')}</th><th>{t('checkout.phone')}</th><th>{t('admin.slots')}</th><th>{t('order.est_total')}</th><th></th><th></th></tr>
        </thead>
        <tbody>
          {shown.map((o) => {
            const next = NEXT_LABEL[o.status];
            const canAdvance =
              next &&
              (o.status !== 'packed' ? true : !variableWeight || o.totals.totalActual != null);
            return (
              <>
                <tr key={o.id} onClick={() => setExpanded(expanded === o.id ? null : o.id)} style={{ cursor: 'pointer' }}>
                  <td>#{o.orderNumber}</td>
                  <td>{o.customer.displayName}{o.placedBy === 'staff' && <span className="muted small"> ☎</span>}</td>
                  <td className="small">{o.customer.phone}</td>
                  <td className="small">{o.delivery.slotDate} {o.delivery.slotLabel}</td>
                  <td>{eur(o.totals.totalActual ?? o.totals.totalEstimate)}</td>
                  <td><StatusChip status={o.status} /></td>
                  <td>
                    {hasPerm('orders.advance') && next && (
                      <button className="btn-secondary" disabled={!canAdvance}
                        onClick={(e) => { e.stopPropagation(); advance(o, next); }}>
                        → {t(`order.status.${next}`)}
                      </button>
                    )}
                  </td>
                </tr>
                {expanded === o.id && (
                  <tr key={o.id + '-x'}>
                    <td colSpan={7}>
                      <div className="stack small">
                        {o.items.map((i) => (
                          <div className="row-between" key={`${i.productId}:${i.variantId ?? ''}`}>
                            <span>
                              {i.productName}{i.variantName && ` · ${i.variantName}`} × {i.actualQty ?? i.requestedQty}{i.unit === 'kg' ? 'kg' : 'pc'}
                              {i.note && <div className="muted">↳ {i.note}</div>}
                            </span>
                            <span>{eur(i.lineActual ?? i.lineEstimate)}</span>
                          </div>
                        ))}
                        <div className="muted">
                          {o.delivery.type === 'pickup' && o.delivery.pickupPoint
                            ? `${t('order.method_pickup')}: ${o.delivery.pickupPoint.name} — ${o.delivery.pickupPoint.address}, ${o.delivery.pickupPoint.locality}`
                            : `${o.delivery.address?.street ?? ''}, ${o.delivery.address?.locality ?? ''}`}
                          {o.delivery.address?.notes && ` · ${o.delivery.address.notes}`}
                          {o.promoCode && ` · promo: ${o.promoCode}`}
                        </div>
                        <div className="row">
                          {hasPerm('orders.cancel') && ORDER_STATUS_FLOW[o.status].includes('cancelled') && (
                            <button className="btn-danger" style={{ alignSelf: 'flex-start' }}
                              onClick={() => advance(o, 'cancelled')}>
                              {t('order.cancel')}
                            </button>
                          )}
                          {hasPerm('orders.advance') && ORDER_STATUS_FLOW[o.status].includes('returned') && (
                            <button className="btn-secondary" style={{ alignSelf: 'flex-start' }}
                              onClick={() => advance(o, 'returned')}>
                              {t('order.returned')}
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
