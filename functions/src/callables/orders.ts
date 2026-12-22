import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { db, REGION, FieldValue, nowIso } from '../lib/admin.js';
import { requireAuth, requireOrderStoreAccess, requireStaffPerm } from '../lib/guard.js';
import { audit } from '../lib/audit.js';
import {
  placeOrderSchema,
  orderOnBehalfSchema,
  recordWeightsSchema,
  advanceStatusSchema,
} from '../../../packages/shared/src/validation/schemas.js';
import {
  estimateLine,
  normalizeRequestedQty,
  estimateTotals,
  actualizeTotals,
  weighLine,
  ORDER_STATUS_FLOW,
  round2,
} from '../../../packages/shared/src/index.js';
import type { Order, OrderItem, OrderStatus } from '../../../packages/shared/src/types/orders.js';
import type { Product, ProductVariant } from '../../../packages/shared/src/types/catalog.js';
import type {
  DeliveryZone,
  DeliverySlot,
  PickupPoint,
} from '../../../packages/shared/src/types/delivery.js';
import type { Promo, LoyaltyRules, ShopSettings } from '../../../packages/shared/src/types/promos.js';

const COUNTER_DOC = 'settings/counters';

/**
 * Registered email/password users must verify their email before ordering.
 * Guests skip this (phone OTP at checkout); Google accounts arrive verified;
 * phone-auth accounts carry no email.
 */
function enforceEmailVerified(request: CallableRequest): void {
  const token = request.auth?.token;
  if (!token) return;
  const provider = (token.firebase as { sign_in_provider?: string })?.sign_in_provider;
  if (provider === 'password' && token.email && token.email_verified !== true) {
    throw new HttpsError(
      'failed-precondition',
      'Verify your email address before placing orders.',
    );
  }
}

async function nextOrderNumber(): Promise<number> {
  return db.runTransaction(async (tx) => {
    const ref = db.doc(COUNTER_DOC);
    const snap = await tx.get(ref);
    const next = ((snap.data()?.orderNumber as number | undefined) ?? 1000) + 1;
    tx.set(ref, { orderNumber: next }, { merge: true });
    return next;
  });
}

async function loadSettings(): Promise<ShopSettings | null> {
  const snap = await db.doc('settings/shop').get();
  return (snap.data() as ShopSettings | undefined) ?? null;
}

async function validatePromo(
  code: string,
  subtotal: number,
): Promise<{ promo: Promo; discount: number } | null> {
  const snap = await db
    .collection('promos')
    .where('code', '==', code.toUpperCase())
    .limit(1)
    .get();
  if (snap.empty) return null;
  const promo = { id: snap.docs[0].id, ...snap.docs[0].data() } as Promo;
  const now = nowIso();
  if (!promo.active) return null;
  if (promo.validFrom && promo.validFrom > now) return null;
  if (promo.validUntil && promo.validUntil < now) return null;
  if (promo.maxUses && promo.usedCount >= promo.maxUses) return null;
  if (subtotal < promo.minOrderValue) return null;
  let discount = 0;
  if (promo.kind === 'percent') discount = round2((subtotal * promo.value) / 100);
  if (promo.kind === 'fixed') discount = Math.min(promo.value, subtotal);
  return { promo, discount };
}

interface PlaceContext {
  uid?: string;
  placedBy: 'customer' | 'staff';
}

async function placeOrderCore(
  raw: unknown,
  ctx: PlaceContext,
): Promise<{ orderId: string; orderNumber: number; totalEstimate: number }> {
  const input = placeOrderSchema.parse(raw);

  // Load products — never trust client prices.
  const refs = input.items.map((i) => db.doc(`products/${i.productId}`));
  const snaps = await db.getAll(...refs);
  const items: OrderItem[] = snaps.map((snap, idx) => {
    if (!snap.exists) throw new HttpsError('failed-precondition', 'Product no longer exists.');
    const product = { id: snap.id, ...snap.data() } as Product;
    if (!product.available) {
      throw new HttpsError('failed-precondition', `Product unavailable: ${product.id}`);
    }
    const itemIn = input.items[idx];
    let variant: ProductVariant | undefined;
    if (product.variants?.length) {
      if (!itemIn.variantId) {
        throw new HttpsError('failed-precondition', `Variant required: ${product.id}`);
      }
      variant = product.variants.find((v) => v.id === itemIn.variantId);
      if (!variant || !variant.available) {
        throw new HttpsError('failed-precondition', `Variant unavailable: ${product.id}`);
      }
    } else if (itemIn.variantId) {
      throw new HttpsError('invalid-argument', `Product has no variants: ${product.id}`);
    }
    const qty =
      product.unit === 'kg'
        ? normalizeRequestedQty(product, itemIn.requestedQty)
        : Math.max(1, Math.round(itemIn.requestedQty));
    const line = estimateLine(product, qty, variant);
    const note = itemIn.note?.trim();
    return note ? { ...line, note } : line;
  });

  const isPickup = input.method === 'pickup';
  let zone: DeliveryZone | undefined;
  let pickupPoint: PickupPoint | undefined;
  if (isPickup) {
    const ppSnap = await db.doc(`pickupPoints/${input.pickupPointId}`).get();
    if (!ppSnap.exists || !(ppSnap.data() as PickupPoint).active) {
      throw new HttpsError('failed-precondition', 'Invalid pickup point.');
    }
    pickupPoint = { id: ppSnap.id, ...ppSnap.data() } as PickupPoint;
  } else {
    const zoneSnap = await db.doc(`deliveryZones/${input.zoneId}`).get();
    if (!zoneSnap.exists || !(zoneSnap.data() as DeliveryZone).active) {
      throw new HttpsError('failed-precondition', 'Invalid delivery zone.');
    }
    zone = { id: zoneSnap.id, ...zoneSnap.data() } as DeliveryZone;
  }

  const slotSnap = await db.doc(`deliverySlots/${input.slotId}`).get();
  if (!slotSnap.exists) throw new HttpsError('failed-precondition', 'Invalid delivery slot.');
  const slot = { id: slotSnap.id, ...slotSnap.data() } as DeliverySlot;
  if (!slot.active || slot.booked >= slot.capacity) {
    throw new HttpsError('failed-precondition', 'Delivery slot is full.');
  }
  if (slot.cutoffAt < nowIso()) {
    throw new HttpsError('failed-precondition', 'Cutoff for this slot has passed.');
  }
  if (isPickup) {
    if (!slot.pickupPointIds?.includes(pickupPoint!.id)) {
      throw new HttpsError('failed-precondition', 'Slot does not serve this pickup point.');
    }
  } else if (slot.zoneIds.length && !slot.zoneIds.includes(zone!.id)) {
    throw new HttpsError('failed-precondition', 'Slot does not serve this zone.');
  }

  const settings = await loadSettings();
  if (settings?.orderingEnabled === false) {
    throw new HttpsError('failed-precondition', 'Ordering is disabled for this shop.');
  }
  const subtotal = items.reduce((s, i) => s + i.lineEstimate, 0);
  const minOrder = Math.max(settings?.minOrderValue ?? 0, zone?.minOrderValue ?? 0);
  if (subtotal < minOrder) {
    throw new HttpsError('failed-precondition', `Minimum order is €${minOrder}.`);
  }

  // Promo + loyalty
  let discount = 0;
  let promo: Promo | undefined;
  if (input.promoCode) {
    const applied = await validatePromo(input.promoCode, subtotal);
    if (!applied) throw new HttpsError('failed-precondition', 'Promo code not applicable.');
    promo = applied.promo;
    discount = applied.discount;
  }
  let loyaltyRedeemed = 0;
  if (input.redeemPoints && ctx.uid) {
    const rulesSnap = await db.doc('loyaltyRules/main').get();
    const rules = rulesSnap.data() as LoyaltyRules | undefined;
    if (rules?.enabled && input.redeemPoints >= rules.minRedeemPoints) {
      const userSnap = await db.doc(`users/${ctx.uid}`).get();
      const balance = (userSnap.data()?.loyaltyPoints as number | undefined) ?? 0;
      const points = Math.min(input.redeemPoints, balance);
      loyaltyRedeemed = round2(points * rules.pointValueEur);
      if (points > 0) {
        await db.doc(`users/${ctx.uid}`).update({
          loyaltyPoints: FieldValue.increment(-points),
        });
      }
    }
  }

  const totals = estimateTotals(
    items,
    isPickup || promo?.kind === 'free_delivery' ? 0 : (zone?.deliveryFee ?? 0),
    discount,
    loyaltyRedeemed,
  );

  const orderNumber = await nextOrderNumber();
  const orderRef = db.collection('orders').doc();
  const order: Omit<Order, 'id'> = {
    orderNumber,
    customer: {
      uid: ctx.uid ?? null,
      displayName: input.customerName,
      phone: input.phone,
      phoneVerified: false,
    },
    items,
    status: 'placed',
    paymentMethod: 'cod',
    delivery: {
      type: input.method,
      ...(zone ? { zoneId: zone.id, zoneName: zone.name } : {}),
      slotId: slot.id,
      slotLabel: slot.windowLabel,
      slotDate: slot.date,
      ...(input.address ? { address: input.address } : {}),
      ...(pickupPoint
        ? {
            pickupPoint: {
              id: pickupPoint.id,
              name: pickupPoint.name.bg ?? Object.values(pickupPoint.name)[0],
              address: pickupPoint.address,
              locality: pickupPoint.locality,
            },
          }
        : {}),
    },
    locale: input.locale ?? 'bg',
    totals,
    promoCode: promo?.code ?? null,
    // Franchise: pickup orders belong to the chosen store; delivery orders to
    // the zone's fulfilling store. Absent = unowned (global staff only).
    ...(isPickup ? { storeId: pickupPoint!.id } : zone?.pickupPointId ? { storeId: zone.pickupPointId } : {}),
    placedBy: ctx.placedBy,
    placedAt: nowIso(),
    updatedAt: nowIso(),
    timeline: [{ status: 'placed', at: nowIso(), by: ctx.uid ?? 'guest' }],
  };

  const batch = db.batch();
  batch.set(orderRef, order);
  batch.update(db.doc(`deliverySlots/${slot.id}`), { booked: FieldValue.increment(1) });
  if (promo) {
    const promoSnap = await db
      .collection('promos')
      .where('code', '==', promo.code.toUpperCase())
      .limit(1)
      .get();
    if (!promoSnap.empty) {
      batch.update(promoSnap.docs[0].ref, { usedCount: FieldValue.increment(1) });
    }
  }
  await batch.commit();

  return { orderId: orderRef.id, orderNumber, totalEstimate: totals.totalEstimate };
}

export const placeOrder = onCall({ region: REGION }, async (request) => {
  try {
    enforceEmailVerified(request);
    return await placeOrderCore(request.data, {
      uid: request.auth?.uid,
      placedBy: 'customer',
    });
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError('invalid-argument', (e as Error).message);
  }
});

export const orderOnBehalf = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'orders.advance');
  try {
    const input = orderOnBehalfSchema.parse(request.data);
    const result = await placeOrderCore(
      { ...input, redeemPoints: 0 },
      { uid: input.customerUid, placedBy: 'staff' },
    );
    await audit(uid, 'order.on_behalf', `orders/${result.orderId}`);
    return result;
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError('invalid-argument', (e as Error).message);
  }
});

export const advanceStatus = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'orders.advance');
  const { orderId, to, note } = advanceStatusSchema.parse(request.data);
  const ref = db.doc(`orders/${orderId}`);
  // Fixed-price shops skip the weighing stage entirely.
  const settings = await loadSettings();
  const variableWeight = settings?.variableWeight !== false;

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Order not found.');
    const order = snap.data() as Order;
    await requireOrderStoreAccess(uid, order);
    const flow = variableWeight
      ? ORDER_STATUS_FLOW
      : { ...ORDER_STATUS_FLOW, confirmed: ['packed', 'cancelled'] as OrderStatus[] };
    const allowed = flow[order.status] ?? [];
    if (!allowed.includes(to as OrderStatus)) {
      throw new HttpsError('failed-precondition', `Cannot go ${order.status} → ${to}.`);
    }
    let items: Order['items'] | undefined;
    let totals = order.totals;
    if (to === 'delivered' && order.totals.totalActual == null) {
      if (variableWeight) {
        throw new HttpsError('failed-precondition', 'Weigh items before delivery.');
      }
      items = order.items.map((i) => weighLine(i, i.requestedQty));
      totals = actualizeTotals(order.totals, items);
    }
    tx.update(ref, {
      status: to,
      updatedAt: nowIso(),
      ...(items ? { items, totals } : {}),
      timeline: FieldValue.arrayUnion({
        status: to,
        at: nowIso(),
        by: uid,
        ...(note ? { note } : {}),
      }),
    });
  });
  await audit(uid, `order.status.${to}`, `orders/${orderId}`, note ? { note } : undefined);
  return { ok: true };
});

export const recordWeights = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'orders.weigh');
  const { orderId, weights } = recordWeightsSchema.parse(request.data);
  const ref = db.doc(`orders/${orderId}`);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Order not found.');
    const order = snap.data() as Order;
    await requireOrderStoreAccess(uid, order);
    if (!['confirmed', 'weighing', 'packed'].includes(order.status)) {
      throw new HttpsError('failed-precondition', `Cannot weigh a ${order.status} order.`);
    }
    // Lines sharing a productId across variants are disambiguated by variantId.
    const lineKey = (p: string, v?: string) => `${p}:${v ?? ''}`;
    const weightMap = new Map(weights.map((w) => [lineKey(w.productId, w.variantId), w.actualQty]));
    const items = order.items.map((item) =>
      weightMap.has(lineKey(item.productId, item.variantId))
        ? weighLine(item, weightMap.get(lineKey(item.productId, item.variantId)) as number)
        : item,
    );
    tx.update(ref, {
      items,
      totals: actualizeTotals(order.totals, items),
      status: order.status === 'confirmed' ? 'weighing' : order.status,
      updatedAt: nowIso(),
      timeline: FieldValue.arrayUnion({ status: 'weighing', at: nowIso(), by: uid }),
    });
  });
  await audit(uid, 'order.weigh', `orders/${orderId}`, { weights });
  return { ok: true };
});

export const cancelOrder = onCall({ region: REGION }, async (request) => {
  const uid = requireAuth(request);
  const { orderId, note } = advanceStatusSchema
    .pick({ orderId: true, note: true })
    .parse(request.data);
  const ref = db.doc(`orders/${orderId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Order not found.');
  const order = snap.data() as Order;

  const isOwner = order.customer.uid === uid;
  if (!isOwner) {
    await requireStaffPerm(request, 'orders.cancel');
    await requireOrderStoreAccess(uid, order);
  }
  if (isOwner && order.status !== 'placed') {
    throw new HttpsError('failed-precondition', 'Too late to cancel — contact the shop.');
  }
  if (!ORDER_STATUS_FLOW[order.status].includes('cancelled')) {
    throw new HttpsError('failed-precondition', `Cannot cancel a ${order.status} order.`);
  }
  await ref.update({
    status: 'cancelled',
    updatedAt: nowIso(),
    timeline: FieldValue.arrayUnion({
      status: 'cancelled',
      at: nowIso(),
      by: uid,
      ...(note ? { note } : {}),
    }),
  });
  // Slot capacity is released by the onOrderWritten trigger.
  await audit(uid, 'order.cancel', `orders/${orderId}`, note ? { note } : undefined);
  return { ok: true };
});
