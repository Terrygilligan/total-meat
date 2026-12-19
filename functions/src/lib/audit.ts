import { db, FieldValue } from './admin.js';

export async function audit(
  actorUid: string,
  action: string,
  target: string,
  detail?: Record<string, unknown>,
): Promise<void> {
  await db.collection('auditLog').add({
    actorUid,
    action,
    target,
    detail: detail ?? {},
    at: FieldValue.serverTimestamp(),
  });
}
