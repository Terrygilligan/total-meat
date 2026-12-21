import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { getAuth } from 'firebase-admin/auth';
import { db, REGION, FieldValue } from '../lib/admin.js';
import { requireAuth, requirePerm } from '../lib/guard.js';
import { audit } from '../lib/audit.js';
import { deleteAccountSchema } from '../../../packages/shared/src/validation/schemas.js';
import type { Order, OrderStatus } from '../../../packages/shared/src/types/orders.js';

/** Terminal statuses — only these orders may survive an erasure. */
const TERMINAL: OrderStatus[] = ['delivered', 'cancelled', 'failed_delivery'];
/** Locale-neutral tombstone for anonymized order snapshots. */
const ERASED_NAME = 'Erased customer';
const BATCH_LIMIT = 400;

/**
 * GDPR Art. 17 erasure. Deletes identity data (users doc, Firebase Auth,
 * mail-queue PII) while delivered orders keep their billing snapshot —
 * minus the uid link — for statutory tax/accounting retention.
 * Cancelled/failed orders are fully anonymized. Open orders block erasure.
 */
export const deleteAccount = onCall({ region: REGION }, async (request) => {
  const callerUid = requireAuth(request);
  const { uid: requestedUid } = deleteAccountSchema.parse(request.data ?? {});
  const targetUid = requestedUid ?? callerUid;
  const requestedBy = targetUid === callerUid ? 'self' : 'staff';
  if (requestedBy === 'staff') await requirePerm(callerUid, 'customers.manage');

  // Staff accounts aren't customer data — offboard via staff.manage first.
  const staffSnap = await db.doc(`staff/${targetUid}`).get();
  if (staffSnap.exists && staffSnap.data()?.active) {
    throw new HttpsError(
      'failed-precondition',
      'Active staff accounts are offboarded via Staff admin, not erased.',
    );
  }

  const ordersSnap = await db
    .collection('orders')
    .where('customer.uid', '==', targetUid)
    .get();
  const open = ordersSnap.docs.filter(
    (d) => !TERMINAL.includes((d.data() as Order).status),
  );
  if (open.length) {
    throw new HttpsError(
      'failed-precondition',
      `${open.length} open order(s) must be delivered or cancelled first.`,
    );
  }

  const auth = getAuth();
  const authUser = await auth.getUser(targetUid).catch(() => null);
  const email = authUser?.email?.toLowerCase();

  // Disable first: blocks new sessions/orders while Firestore work proceeds.
  if (authUser && !authUser.disabled) {
    await auth.updateUser(targetUid, { disabled: true });
  }

  let batch = db.batch();
  let pending = 0;
  const flush = async () => {
    if (pending) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  };

  let retained = 0;
  let anonymized = 0;
  for (const doc of ordersSnap.docs) {
    const order = doc.data() as Order;
    if (order.status === 'delivered') {
      // Billing snapshot stays legible for tax audits; uid link is cut.
      batch.update(doc.ref, { 'customer.uid': null });
      retained++;
    } else {
      batch.update(doc.ref, {
        'customer.uid': null,
        'customer.displayName': ERASED_NAME,
        'customer.phone': '',
        'delivery.address': FieldValue.delete(),
      });
      anonymized++;
    }
    if (++pending >= BATCH_LIMIT) await flush();
  }

  // Mail queue docs carry recipient PII — `to` is string | string[].
  let mailPurged = 0;
  if (email) {
    const [asString, asArray] = await Promise.all([
      db.collection('mail').where('to', '==', email).get(),
      db.collection('mail').where('to', 'array-contains', email).get(),
    ]);
    const refs = new Map([...asString.docs, ...asArray.docs].map((d) => [d.id, d.ref]));
    for (const ref of refs.values()) {
      batch.delete(ref);
      if (++pending >= BATCH_LIMIT) await flush();
    }
    mailPurged = refs.size;
  }
  await flush();

  await db.recursiveDelete(db.doc(`users/${targetUid}`));

  if (authUser) {
    await auth
      .deleteUser(targetUid)
      .catch((e) =>
        logger.error('auth deleteUser failed after erasure', { uid: targetUid, error: e }),
      );
  }

  await audit(callerUid, 'account.erasure', `users/${targetUid}`, {
    requestedBy,
    ordersRetained: retained,
    ordersAnonymized: anonymized,
    mailPurged,
    retentionBasis:
      'delivered-order billing snapshots retained under statutory tax/accounting obligation',
  });
  return { ok: true };
});
