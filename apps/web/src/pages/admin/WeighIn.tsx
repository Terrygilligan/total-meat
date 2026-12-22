import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import type { Order } from '@shared/index';
import StatusChip from '../../components/StatusChip';
import { eur } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';

const WEIGH_STATUSES = ['confirmed', 'weighing', 'packed'];
// Lines sharing a productId across variants are disambiguated by variantId.
const lineKey = (i: { productId: string; variantId?: string }) =>
  `${i.productId}:${i.variantId ?? ''}`;

export default function WeighIn() {
  const { t } = useTranslation();
  const { staff } = useAuth();
  // 'in' can't combine with a second 'in' → scoped staff query per store.
  const storeIds = staff?.storeIds ?? [];
  const [orders, setOrders] = useState<Order[]>([]);
  const [selected, setSelected] = useState<Order | null>(null);
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const load = async () => {
    const run = (sid?: string) =>
      getDocs(
        sid
          ? query(
              collection(db, 'orders'),
              where('storeId', '==', sid),
              where('status', 'in', WEIGH_STATUSES),
              orderBy('placedAt', 'asc'),
            )
          : query(
              collection(db, 'orders'),
              where('status', 'in', WEIGH_STATUSES),
              orderBy('placedAt', 'asc'),
            ),
      ).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }) as Order));
    const lists = storeIds.length
      ? await Promise.all(storeIds.map((sid) => run(sid)))
      : [await run()];
    setOrders(lists.flat().sort((a, b) => a.placedAt.localeCompare(b.placedAt)));
  };
  useEffect(() => { void load(); }, []);

  const pick = (o: Order) => {
    setSelected(o);
    setDone(false);
    setWeights(
      Object.fromEntries(o.items.map((i) => [lineKey(i), String(i.actualQty ?? i.requestedQty)])),
    );
  };

  const liveTotal = useMemo(() => {
    if (!selected) return 0;
    const sub = selected.items.reduce((s, i) => {
      const w = parseFloat(weights[lineKey(i)] ?? '0');
      return s + (Number.isFinite(w) ? w : i.requestedQty) * i.pricePerUnit;
    }, 0);
    return Math.max(0, sub + selected.totals.deliveryFee - selected.totals.discount - selected.totals.loyaltyRedeemed);
  }, [selected, weights]);

  const save = async () => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await api.recordWeights({
        orderId: selected.id,
        weights: selected.items.map((i) => ({
          productId: i.productId,
          ...(i.variantId ? { variantId: i.variantId } : {}),
          actualQty: parseFloat(weights[lineKey(i)] ?? '0') || i.requestedQty,
        })),
      });
      setDone(true);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="two-col" style={{ gridTemplateColumns: '320px 1fr' }}>
      <div className="stack">
        <h3>{t('admin.weigh')}</h3>
        {orders.map((o) => (
          <div
            key={o.id}
            className="card"
            onClick={() => pick(o)}
            style={{ cursor: 'pointer', borderColor: selected?.id === o.id ? 'var(--accent-primary)' : undefined }}
          >
            <div className="row-between">
              <strong>#{o.orderNumber} {o.customer.displayName}</strong>
              <StatusChip status={o.status} />
            </div>
            <div className="muted small">{o.delivery.slotDate} {o.delivery.slotLabel}</div>
          </div>
        ))}
        {orders.length === 0 && <p className="muted small">{t('cart.empty')}</p>}
      </div>

      {selected ? (
        <div className="stack">
          <div className="card stack">
            <h3>#{selected.orderNumber} — {t('admin.weigh_hint')}</h3>
            <table>
              <thead><tr><th>{t('admin.products')}</th><th>{t('product.quantity')}</th><th>{t('admin.actual_kg')}</th><th>€</th></tr></thead>
              <tbody>
                {selected.items.map((i) => (
                  <tr key={lineKey(i)}>
                    <td>
                      {i.productName}{i.variantName && ` · ${i.variantName}`}
                      {i.note && <div className="muted small">↳ {i.note}</div>}
                    </td>
                    <td>{i.requestedQty}{i.unit === 'kg' ? 'kg' : 'pc'}</td>
                    <td>
                      <input
                        type="number"
                        step={i.unit === 'kg' ? '0.01' : '1'}
                        min="0"
                        style={{ maxWidth: 110 }}
                        value={weights[lineKey(i)] ?? ''}
                        onChange={(e) => setWeights({ ...weights, [lineKey(i)]: e.target.value })}
                      />
                    </td>
                    <td>{eur((parseFloat(weights[lineKey(i)] ?? '0') || 0) * i.pricePerUnit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row-between" style={{ fontSize: '1.2rem', fontWeight: 800 }}>
              <span>{t('order.final_total')}</span>
              <span className="price-tag">{eur(liveTotal)}</span>
            </div>
            <div className="row">
              <button className="btn-primary" disabled={busy} onClick={save}>{t('admin.save_weights')}</button>
              {done && (
                <button className="btn-secondary" onClick={() => window.print()}>{t('admin.print_receipt')}</button>
              )}
            </div>
            {error && <div className="notice notice-err">{error}</div>}
            {done && <div className="notice notice-ok">✓ {t('admin.save_weights')}</div>}
          </div>

          {/* Printable receipt — paper surface */}
          <div className="paper" id="receipt" style={{ maxWidth: 400 }}>
            <h3 style={{ margin: '0 0 0.5rem' }}>#{selected.orderNumber}</h3>
            <div className="small">{selected.delivery.slotDate} {selected.delivery.slotLabel} — {selected.customer.displayName}, {selected.customer.phone}</div>
            <hr style={{ border: 'none', borderTop: '1px dashed #999' }} />
            {selected.items.map((i) => (
              <div className="row-between small" key={lineKey(i)}>
                <span>{i.productName}{i.variantName && ` · ${i.variantName}`} × {weights[lineKey(i)] ?? i.requestedQty}{i.unit === 'kg' ? 'kg' : 'pc'}</span>
                <span>{eur((parseFloat(weights[lineKey(i)] ?? '0') || 0) * i.pricePerUnit)}</span>
              </div>
            ))}
            <div className="row-between small"><span>{t('checkout.delivery_fee')}</span><span>{eur(selected.totals.deliveryFee)}</span></div>
            {selected.totals.discount > 0 && (
              <div className="row-between small"><span>{t('checkout.discount')}</span><span>-{eur(selected.totals.discount)}</span></div>
            )}
            <hr style={{ border: 'none', borderTop: '1px dashed #999' }} />
            <div className="row-between" style={{ fontWeight: 800, fontSize: '1.1rem' }}>
              <span>{t('order.final_total')}</span><span>{eur(liveTotal)}</span>
            </div>
            <div className="small" style={{ marginTop: '0.5rem' }}>{t('checkout.cod_note')}</div>
          </div>
        </div>
      ) : (
        <p className="muted">{t('admin.weigh_hint')}</p>
      )}
    </div>
  );
}
