import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, REGION, nowIso, FieldValue } from '../lib/admin.js';
import { requireStaffPerm } from '../lib/guard.js';
import { audit } from '../lib/audit.js';
import {
  zoneSchema,
  slotSchema,
  checkZoneSchema,
  pickupPointSchema,
} from '../../../packages/shared/src/validation/schemas.js';
import type {
  DeliveryZone,
  DeliverySlot,
  PickupPoint,
} from '../../../packages/shared/src/types/delivery.js';

const norm = (s: string) =>
  s.trim().toLowerCase().replace(/[а-я]/g, (c) => c); // keep cyrillic, just case-fold

export const checkZone = onCall({ region: REGION }, async (request) => {
  const { locality, postalCode } = checkZoneSchema.parse(request.data);
  const zones = await db.collection('deliveryZones').where('active', '==', true).get();
  const needle = norm(locality);
  const match = zones.docs
    .map((d) => ({ id: d.id, ...d.data() }) as DeliveryZone)
    .find(
      (z) =>
        z.localities.some((l) => norm(l) === needle) ||
        (postalCode && z.postalCodes?.includes(postalCode)),
    );
  return { served: !!match, zone: match ?? null };
});

export const listSlots = onCall({ region: REGION }, async (request) => {
  const { zoneId, pickupPointId } = (request.data ?? {}) as {
    zoneId?: string;
    pickupPointId?: string;
  };
  const now = nowIso();
  const snap = await db
    .collection('deliverySlots')
    .where('active', '==', true)
    .where('date', '>=', now.slice(0, 10))
    .orderBy('date')
    .limit(60)
    .get();
  const slots = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as DeliverySlot)
    .filter(
      (s) =>
        s.booked < s.capacity &&
        s.cutoffAt > now &&
        (pickupPointId
          ? s.pickupPointIds?.includes(pickupPointId)
          : !zoneId || s.zoneIds.length === 0 || s.zoneIds.includes(zoneId)),
    );
  return { slots };
});

export const upsertZone = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'zones.manage');
  const { id, ...data } = request.data as { id?: string } & Record<string, unknown>;
  const parsed = zoneSchema.parse(data);
  const { pickupPointId, ...rest } = parsed;
  const ref = id ? db.doc(`deliveryZones/${id}`) : db.collection('deliveryZones').doc();
  await ref.set(
    {
      ...rest,
      ...(pickupPointId
        ? { pickupPointId }
        : pickupPointId === null
          ? { pickupPointId: FieldValue.delete() }
          : {}),
    },
    { merge: true },
  );
  await audit(uid, id ? 'zone.update' : 'zone.create', `deliveryZones/${ref.id}`);
  return { id: ref.id };
});

export const upsertSlot = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'slots.manage');
  const { id, ...data } = request.data as { id?: string } & Record<string, unknown>;
  const parsed = slotSchema.parse(data);
  const ref = id ? db.doc(`deliverySlots/${id}`) : db.collection('deliverySlots').doc();
  await ref.set(id ? parsed : { ...parsed, booked: 0 }, { merge: true });
  await audit(uid, id ? 'slot.update' : 'slot.create', `deliverySlots/${ref.id}`);
  return { id: ref.id };
});

export const deleteSlot = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'slots.manage');
  const { id } = request.data as { id?: string };
  if (!id) throw new HttpsError('invalid-argument', 'id required');
  await db.doc(`deliverySlots/${id}`).update({ active: false });
  await audit(uid, 'slot.deactivate', `deliverySlots/${id}`);
  return { ok: true };
});

export const upsertPickupPoint = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'zones.manage');
  const { id, ...data } = request.data as { id?: string } & Record<string, unknown>;
  const parsed = pickupPointSchema.parse(data);
  const ref = id ? db.doc(`pickupPoints/${id}`) : db.collection('pickupPoints').doc();
  await ref.set(parsed, { merge: true });
  await audit(uid, id ? 'pickupPoint.update' : 'pickupPoint.create', `pickupPoints/${ref.id}`);
  return { id: ref.id };
});

export const deletePickupPoint = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'zones.manage');
  const { id } = request.data as { id?: string };
  if (!id) throw new HttpsError('invalid-argument', 'id required');
  await db.doc(`pickupPoints/${id}`).update({ active: false });
  await audit(uid, 'pickupPoint.deactivate', `pickupPoints/${id}`);
  return { ok: true };
});

/** Bulk-generate weekday slots for the next N days — saves admin tedium. */
export const generateSlots = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'slots.manage');
  const { days, windows, zoneIds, pickupPointIds, capacity, cutoffHour } = request.data as {
    days: number;
    windows: { label: string; start: string; end: string }[];
    zoneIds: string[];
    pickupPointIds?: string[];
    capacity: number;
    cutoffHour: number;
  };
  if (!days || days < 1 || days > 14 || !windows?.length) {
    throw new HttpsError('invalid-argument', 'days (1-14) and windows required');
  }
  const batch = db.batch();
  const created: string[] = [];
  for (let d = 0; d < days; d++) {
    const date = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    for (const w of windows) {
      const ref = db.collection('deliverySlots').doc();
      batch.set(ref, {
        date,
        windowLabel: w.label,
        startTime: w.start,
        endTime: w.end,
        zoneIds: zoneIds ?? [],
        ...(pickupPointIds?.length ? { pickupPointIds } : {}),
        capacity,
        booked: 0,
        cutoffAt: `${date}T${String(cutoffHour).padStart(2, '0')}:00:00.000Z`,
        active: true,
      });
      created.push(`${date} ${w.label}`);
    }
  }
  await batch.commit();
  await audit(uid, 'slot.generate', 'deliverySlots', { count: created.length });
  return { created: created.length };
});
