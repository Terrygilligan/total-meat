import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import { api } from '../lib/api';
import type { Order } from '@shared/index';
import StatusChip from '../components/StatusChip';
import { eur } from '../lib/format';

export default function OrderDetailPage() {
  const { orderId } = useParams();
  const { t } = useTranslation();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!orderId) return;
    return onSnapshot(doc(db, 'orders', orderId), (snap) => {
      if (snap.exists()) setOrder({ id: snap.id, ...snap.data() } as Order);
    });
  }, [orderId]);

  if (!order) return <p className="muted">{t('common.loading')}</p>;

  const cancel = async () => {
    try {
      await api.cancelOrder({ orderId: order.id });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="two-col mt-2">
      <div className="stack">
        <div className="row-between">
          <h2>{t('order.number', { num: order.orderNumber })}</h2>
          <StatusChip status={order.status} />
        </div>
        <div className="card stack">
          {order.items.map((i) => (
            <div className="row-between" key={`${i.productId}:${i.variantId ?? ''}`}>
              <span>
                {i.productName}{i.variantName && ` · ${i.variantName}`} × {i.actualQty ?? i.requestedQty}
                {i.unit === 'kg' ? 'kg' : 'pc'}
                {i.actualQty && i.actualQty !== i.requestedQty && (
                  <span className="muted small"> (est. {i.requestedQty})</span>
                )}
                {i.note && <div className="muted small">↳ {i.note}</div>}
              </span>
              <span>{eur(i.lineActual ?? i.lineEstimate)}</span>
            </div>
          ))}
          <div className="row-between"><span className="muted">{t('checkout.delivery_fee')}</span><span>{eur(order.totals.deliveryFee)}</span></div>
          {order.totals.discount > 0 && (
            <div className="row-between"><span className="muted">{t('checkout.discount')}</span><span>-{eur(order.totals.discount)}</span></div>
          )}
          <div className="row-between" style={{ fontWeight: 800, borderTop: '1px solid var(--line-strong)', paddingTop: '0.6rem' }}>
            <span>{order.totals.totalActual != null ? t('order.final_total') : t('order.est_total')}</span>
            <span>{eur(order.totals.totalActual ?? order.totals.totalEstimate)}</span>
          </div>
        </div>
        {order.status === 'placed' && (
          <button className="btn-danger" onClick={cancel}>{t('order.cancel')}</button>
        )}
        {error && <div className="notice notice-err">{error}</div>}
      </div>
      <div className="card stack">
        <h3 style={{ margin: 0 }}>{t('order.track')}</h3>
        {order.timeline.map((ev, idx) => (
          <div className="row" key={idx}>
            <StatusChip status={ev.status} />
            <span className="muted small">{new Date(ev.at).toLocaleString('bg-BG')}</span>
          </div>
        ))}
        <div className="mt-2 muted small">
          {order.delivery.type === 'pickup' && order.delivery.pickupPoint ? (
            <>
              {t('order.method_pickup')}: {order.delivery.pickupPoint.name} ·{' '}
              {order.delivery.slotDate} {order.delivery.slotLabel}
              <br />
              {order.delivery.pickupPoint.address}, {order.delivery.pickupPoint.locality}
            </>
          ) : (
            <>
              {order.delivery.zoneName} · {order.delivery.slotDate} {order.delivery.slotLabel}
              {order.delivery.address && (
                <>
                  <br />
                  {order.delivery.address.street}, {order.delivery.address.locality}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
