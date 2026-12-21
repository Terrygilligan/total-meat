import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, REGION, nowIso } from '../lib/admin.js';
import { requireStaffPerm, requireOrderStoreAccess, assertStoreScope } from '../lib/guard.js';
import { audit } from '../lib/audit.js';
import {
  jobSchema,
  jobApplicationSchema,
  updateJobApplicationSchema,
} from '../../../packages/shared/src/validation/schemas.js';
import type {
  JobOpening,
  JobApplication,
} from '../../../packages/shared/src/types/jobs.js';

/** Bulgaria PDPA Art. 25k — unsuccessful applicants' data max 6 months. */
const RETENTION_MS = 183 * 24 * 60 * 60 * 1000;

export const upsertJob = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'jobs.manage');
  const { id, ...data } = request.data as { id?: string } & Record<string, unknown>;
  const parsed = jobSchema.parse(data);
  const storeIds = (await db.doc(`staff/${uid}`).get()).data()?.storeIds as
    | string[]
    | undefined;
  // Destination store must be in scope (absent storeId = company-wide → global only).
  assertStoreScope(storeIds, { storeId: parsed.storeId ?? undefined });
  const ref = id ? db.doc(`jobs/${id}`) : db.collection('jobs').doc();
  if (id) {
    // The posting's CURRENT owner must also be in scope — a scoped manager
    // can't take over or move another store's listing.
    const existing = (await ref.get()).data() as JobOpening | undefined;
    if (existing) assertStoreScope(storeIds, { storeId: existing.storeId });
  }
  await ref.set(
    {
      ...parsed,
      ...(id ? {} : { createdAt: nowIso(), createdBy: uid }),
      updatedAt: nowIso(),
    },
    { merge: true },
  );
  await audit(uid, id ? 'job.update' : 'job.create', `jobs/${ref.id}`, {
    storeId: parsed.storeId ?? null,
  });
  return { id: ref.id };
});

export const deleteJob = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'jobs.manage');
  const { id } = request.data as { id?: string };
  if (!id) throw new HttpsError('invalid-argument', 'id required');
  const ref = db.doc(`jobs/${id}`);
  const existing = (await ref.get()).data() as JobOpening | undefined;
  if (existing) await requireOrderStoreAccess(uid, { storeId: existing.storeId });
  await ref.delete();
  await audit(uid, 'job.delete', `jobs/${id}`, { storeId: existing?.storeId ?? null });
  return { ok: true };
});

/** Public (no auth): guest applicants. Abuse surface = same class as guest placeOrder. */
export const applyForJob = onCall({ region: REGION }, async (request) => {
  const input = jobApplicationSchema.parse(request.data);
  const jobSnap = await db.doc(`jobs/${input.jobId}`).get();
  const job = jobSnap.data() as JobOpening | undefined;
  if (!job?.active) {
    throw new HttpsError('failed-precondition', 'This position is no longer open.');
  }
  const now = Date.now();
  const deleteAfter = new Date(now + RETENTION_MS).toISOString();
  const appRef = await db.collection('jobApplications').add({
    jobId: input.jobId,
    jobTitle: job.title.bg ?? Object.values(job.title)[0] ?? '',
    ...(job.storeId ? { storeId: job.storeId } : {}),
    name: input.name,
    phone: input.phone,
    ...(input.message ? { message: input.message } : {}),
    ...(input.locale ? { locale: input.locale } : {}),
    status: 'new',
    createdAt: nowIso(),
    deleteAfter,
  });

  // Notify the shop — mail never blocks (sendMail no-ops without a key).
  try {
    const settingsSnap = await db.doc('settings/shop').get();
    const to = job.contactEmail ?? (settingsSnap.data()?.email as string | undefined);
    if (to) {
      await db.collection('mail').add({
        to,
        message: {
          subject: `Нова кандидатура: ${job.title.bg ?? ''}`,
          text:
            `${input.name} (${input.phone}) кандидатства за „${job.title.bg ?? ''}".` +
            (input.message ? `\n\n${input.message}` : ''),
        },
        // Carries applicant PII — same retention as the application itself.
        expiresAt: deleteAfter,
      });
    }
  } catch {
    // Mail is best-effort; the application already landed.
  }

  // Immutable log stays PII-free — applicant name lives only in the application doc.
  await audit('anon', 'job.application', `jobApplications/${appRef.id}`, {
    jobId: input.jobId,
    storeId: job.storeId ?? null,
  });
  return { ok: true };
});

export const updateJobApplication = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'jobs.manage');
  const { id, status, delete: del } = updateJobApplicationSchema.parse(request.data);
  const ref = db.doc(`jobApplications/${id}`);
  const app = (await ref.get()).data() as JobApplication | undefined;
  if (!app) throw new HttpsError('not-found', 'Application not found.');
  await requireOrderStoreAccess(uid, { storeId: app.storeId });
  if (del) {
    await ref.delete();
    await audit(uid, 'job.application.delete', `jobApplications/${id}`, {
      jobId: app.jobId,
      storeId: app.storeId ?? null,
    });
  } else if (status) {
    await ref.update({ status });
    await audit(uid, 'job.application.status', `jobApplications/${id}`, {
      status,
      jobId: app.jobId,
      storeId: app.storeId ?? null,
    });
  }
  return { ok: true };
});
