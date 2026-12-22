import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, REGION, nowIso } from '../lib/admin.js';
import { requireStaffPerm } from '../lib/guard.js';
import { audit } from '../lib/audit.js';

export const updateSettings = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'settings.manage');
  const data = request.data as Record<string, unknown>;
  const allowed = [
    'shopName',
    'phone',
    'email',
    'minOrderValue',
    'orderCutoffHour',
    'showBgnDual',
    'phoneVerificationRequired',
    'estimatedToleranceNote',
    'variableWeight',
    'orderingEnabled',
    'legal',
  ];
  const patch: Record<string, unknown> = { updatedAt: nowIso() };
  for (const key of allowed) {
    if (key in data) patch[key] = data[key];
  }
  await db.doc('settings/shop').set({ id: 'shop', currency: 'EUR', ...patch }, { merge: true });
  await audit(uid, 'settings.update', 'settings/shop', patch);
  return { ok: true };
});

export const upsertEmailTemplate = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'templates.manage');
  const { id, subject, bodyHtml, bodyText } = request.data as {
    id: string;
    subject: string | Record<string, string>;
    bodyHtml?: string | Record<string, string>;
    bodyText?: string | Record<string, string>;
  };
  if (!id || !subject) throw new HttpsError('invalid-argument', 'id and subject required');
  await db.doc(`emailTemplates/${id}`).set(
    { id, subject, bodyHtml: bodyHtml ?? '', bodyText: bodyText ?? '', updatedAt: nowIso() },
    { merge: true },
  );
  await audit(uid, 'template.update', `emailTemplates/${id}`);
  return { ok: true };
});
