import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, REGION, nowIso, FieldValue } from '../lib/admin.js';
import { requireStaffPerm, requireAuth } from '../lib/guard.js';
import { audit } from '../lib/audit.js';
import {
  promoSchema,
  applyPromoSchema,
} from '../../../packages/shared/src/validation/schemas.js';
import type { Promo } from '../../../packages/shared/src/types/promos.js';
import { round2 } from '../../../packages/shared/src/pricing.js';

/** Public-facing check so the checkout can preview a code before placing. */
export const applyPromo = onCall({ region: REGION }, async (request) => {
  const { code, subtotal } = applyPromoSchema.parse(request.data);
  const snap = await db
    .collection('promos')
    .where('code', '==', code.toUpperCase())
    .limit(1)
    .get();
  if (snap.empty) return { valid: false };
  const promo = { id: snap.docs[0].id, ...snap.docs[0].data() } as Promo;
  const now = nowIso();
  const valid =
    promo.active &&
    (!promo.validFrom || promo.validFrom <= now) &&
    (!promo.validUntil || promo.validUntil >= now) &&
    (!promo.maxUses || promo.usedCount < promo.maxUses) &&
    subtotal >= promo.minOrderValue;
  if (!valid) return { valid: false };
  const discount =
    promo.kind === 'percent'
      ? round2((subtotal * promo.value) / 100)
      : promo.kind === 'fixed'
        ? Math.min(promo.value, subtotal)
        : 0;
  return { valid: true, kind: promo.kind, discount };
});

export const upsertPromo = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'promos.manage');
  const { id, ...data } = request.data as { id?: string } & Record<string, unknown>;
  const parsed = promoSchema.parse(data);
  const ref = id ? db.doc(`promos/${id}`) : db.collection('promos').doc();
  await ref.set(
    {
      ...parsed,
      code: parsed.code.toUpperCase(),
      ...(id ? {} : { usedCount: 0, createdAt: nowIso() }),
    },
    { merge: true },
  );
  await audit(uid, id ? 'promo.update' : 'promo.create', `promos/${ref.id}`);
  return { id: ref.id };
});

export const deletePromo = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'promos.manage');
  const { id } = request.data as { id?: string };
  if (!id) throw new HttpsError('invalid-argument', 'id required');
  await db.doc(`promos/${id}`).update({ active: false });
  await audit(uid, 'promo.deactivate', `promos/${id}`);
  return { ok: true };
});

export const updateLoyaltyRules = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'promos.manage');
  const { earnPerEuro, pointValueEur, minRedeemPoints, enabled } = request.data as {
    earnPerEuro: number;
    pointValueEur: number;
    minRedeemPoints: number;
    enabled: boolean;
  };
  await db.doc('loyaltyRules/main').set(
    { earnPerEuro, pointValueEur, minRedeemPoints, enabled },
    { merge: true },
  );
  await audit(uid, 'loyalty.update', 'loyaltyRules/main');
  return { ok: true };
});

/** Manual loyalty adjustment by staff (compensation, corrections). */
export const adjustLoyalty = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'customers.manage');
  const { targetUid, delta, reason } = request.data as {
    targetUid: string;
    delta: number;
    reason: string;
  };
  if (!targetUid || !Number.isFinite(delta) || !reason) {
    throw new HttpsError('invalid-argument', 'targetUid, delta, reason required');
  }
  await db.doc(`users/${targetUid}`).update({
    loyaltyPoints: FieldValue.increment(delta),
  });
  await audit(uid, 'loyalty.adjust', `users/${targetUid}`, { delta, reason });
  return { ok: true };
});
