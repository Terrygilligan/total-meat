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
}

export async function requireStaffPerm(
  request: { auth?: { uid: string } | null },
  perm: Permission,
): Promise<string> {
  const uid = requireAuth(request);
  await requirePerm(uid, perm);
  return uid;
}
