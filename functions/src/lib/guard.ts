import { HttpsError } from 'firebase-functions/v2/https';
import { db } from './admin.js';
import type { Permission } from '../../../packages/shared/src/types/users.js';

export function requireAuth(request: { auth?: { uid: string } | null }): string {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in required.');
  }
  return request.auth.uid;
}

export async function requirePerm(uid: string, perm: Permission): Promise<void> {
  const snap = await db.doc(`staff/${uid}`).get();
  const data = snap.data();
  const perms: string[] = data?.permissions ?? [];
  if (!data?.active || !(perms.includes(perm) || perms.includes('owner'))) {
    throw new HttpsError('permission-denied', `Missing permission: ${perm}`);
  }
  if (
    !perm.startsWith('orders.') &&
    !perm.startsWith('jobs.') &&
    (data?.storeIds ?? []).length
  ) {
    throw new HttpsError(
      'permission-denied',
      `Store-scoped staff may only use orders.* / jobs.* permissions (requested: ${perm})`,
    );
  }
}

export async function requireStaffPerm(
  request: { auth?: { uid: string } | null },
  perm: Permission,
): Promise<string> {
  const uid = requireAuth(request);
  await requirePerm(uid, perm);
  return uid;
}

/**
 * Franchise scoping: staff with non-empty storeIds may only act on docs
 * belonging to one of their stores (orders, jobs, jobApplications — any doc
 * carrying a storeId field). Empty/absent storeIds = global staff.
 * Unowned docs (no storeId) are out of scope for store-scoped staff.
 */
export function assertStoreScope(
  storeIds: string[] | undefined,
  doc: { storeId?: string },
): void {
  const ids = storeIds ?? [];
  if (ids.length && !(doc.storeId && ids.includes(doc.storeId))) {
    throw new HttpsError('permission-denied', 'Document belongs to another store.');
  }
}

export async function requireOrderStoreAccess(
  uid: string,
  order: { storeId?: string },
): Promise<void> {
  const snap = await db.doc(`staff/${uid}`).get();
  assertStoreScope(snap.data()?.storeIds, order);
}
