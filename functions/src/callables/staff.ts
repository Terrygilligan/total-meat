import { HttpsError, onCall } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { db, REGION, nowIso } from '../lib/admin.js';
import { requireStaffPerm } from '../lib/guard.js';
import { audit } from '../lib/audit.js';
import {
  setPermissionsSchema,
  profileSchema,
} from '../../../packages/shared/src/validation/schemas.js';
import { requireAuth } from '../lib/guard.js';

export const setStaffPermissions = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'staff.manage');
  const input = setPermissionsSchema.parse(request.data);
  const target = db.doc(`staff/${input.uid}`);
  const existing = await target.get();
  const targetData = existing.data();
  if (targetData?.permissions?.includes('owner')) {
    throw new HttpsError('failed-precondition', 'Cannot modify an owner account.');
  }
  const authUser = await (await import('firebase-admin/auth')).getAuth().getUser(input.uid).catch(() => null);
  await target.set(
    {
      uid: input.uid,
      displayName: authUser?.displayName ?? targetData?.displayName ?? '',
      email: authUser?.email ?? targetData?.email ?? '',
      permissions: input.permissions,
      ...(input.storeIds !== undefined ? { storeIds: input.storeIds } : {}),
      active: input.active,
      createdAt: existing.exists ? targetData?.createdAt : nowIso(),
      createdBy: uid,
    },
    { merge: true },
  );
  await audit(uid, 'staff.set_permissions', `staff/${input.uid}`, {
    permissions: input.permissions,
    ...(input.storeIds !== undefined ? { storeIds: input.storeIds } : {}),
    active: input.active,
  });
  return { ok: true };
});

export const upsertProfile = onCall({ region: REGION }, async (request) => {
  const uid = requireAuth(request);
  const parsed = profileSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'invalid profile');
  }
  const input = parsed.data;
  const ref = db.doc(`users/${uid}`);
  const snap = await ref.get();
  await ref.set(
    {
      uid,
      displayName: input.displayName,
      phone: input.phone,
      addresses: input.addresses,
      ...(request.auth?.token.email ? { email: request.auth.token.email } : {}),
      ...(snap.exists ? {} : { loyaltyPoints: 0, phoneVerified: false, createdAt: nowIso() }),
    },
    { merge: true },
  );
  return { ok: true };
});

/** Stores an FCM registration token for order-status push. Client writes are denied → via callable. */
export const saveFcmToken = onCall({ region: REGION }, async (request) => {
  const uid = requireAuth(request);
  const token = (request.data as { token?: string }).token;
  if (typeof token !== 'string' || token.length < 10 || token.length > 4096) {
    throw new HttpsError('invalid-argument', 'token required');
  }
  await db.doc(`users/${uid}`).set(
    { fcmTokens: admin.firestore.FieldValue.arrayUnion(token) },
    { merge: true },
  );
  return { ok: true };
});

/** Marks the caller's phone as verified after Firebase phone-auth completes client-side. */
export const markPhoneVerified = onCall({ region: REGION }, async (request) => {
  const uid = requireAuth(request);
  const phone = request.auth?.token.phone_number as string | undefined;
  if (!phone) {
    throw new HttpsError('failed-precondition', 'No verified phone on this session.');
  }
  await db.doc(`users/${uid}`).set(
    { phone, phoneVerified: true },
    { merge: true },
  );
  return { ok: true };
});
