// Trial lifecycle: owner-initiated export + the daily sweeper.
// T-3/T-1 warn → T-0 export+suspend → T+7 archive(delete project) → T+37 scrub.
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions/v2';
import { Timestamp } from 'firebase-admin/firestore';
import { clientsCol, getClient, transition, type ClientDoc } from '../lib/registry.js';
import { deleteHostingSite, deleteProject } from '../lib/gcp.js';
import { sendMail, brevoKey } from '../lib/mail.js';

const REGION = 'europe-west3';
const now = () => Timestamp.now();
const DAY = 24 * 3600 * 1000;

export const requestExport = onCall({ region: REGION }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'sign in first');
  const id = String((request.data as { clientId?: string })?.clientId || '');
  const client = await getClient(id);
  if (!client) throw new HttpsError('not-found', id);
  if (client.data.ownerUid !== request.auth.uid)
    throw new HttpsError('permission-denied', 'not your site');
  // The runner performs the dump (it holds the silo-side tooling); flag it.
  await transition(
    id,
    { ctx: { ...client.data.ctx, exportRequested: true } },
    { at: new Date().toISOString(), type: 'export.requested' },
  );
  return { ok: true, note: 'export queued — a download link is mailed when ready' };
});

// ——— sweeper ———

function trialDaysLeft(c: ClientDoc): number | null {
  if (!c.trialEndsAt) return null;
  return Math.ceil((c.trialEndsAt.toMillis() - Date.now()) / DAY);
}

function alreadySent(c: ClientDoc, type: string): boolean {
  return ((c as unknown as { events?: { type: string }[] }).events || []).some(
    (e) => e.type === type,
  );
}

async function suspendSilo(id: string, c: ClientDoc): Promise<void> {
  // hosting off = delete the site. Project + functions stay so the export
  // path remains viable; deletion comes at T+7.
  if (c.projectId && c.slug) {
    await deleteHostingSite(c.projectId, c.slug).catch((e) => {
      logger.warn('hosting delete failed (already gone?)', { id, error: String(e).slice(0, 120) });
    });
  }
  await transition(
    id,
    { status: 'suspended', suspendReason: 'trial_expired' },
    { at: new Date().toISOString(), type: 'trial.suspended', detail: 'hosting site removed' },
  );
}

async function archiveSilo(id: string, c: ClientDoc): Promise<void> {
  await deleteProject(c.projectId).catch((e) => {
    logger.error('project delete failed', { id, error: String(e).slice(0, 200) });
    throw e; // leave for next sweep — deleting a paying project's data must not half-happen
  });
  await transition(
    id,
    { status: 'archived' },
    { at: new Date().toISOString(), type: 'trial.archived', detail: `project ${c.projectId} deleted` },
  );
}

export const dailyClientSweep = onSchedule(
  { region: REGION, schedule: 'every day 06:00', timeZone: 'Europe/Sofia', secrets: [brevoKey] },
  async () => {
    const snap = await clientsCol().get();
    for (const doc of snap.docs) {
      const c = doc.data() as ClientDoc;
      const id = doc.id;
      try {
        // 'live' is the pre-2026-12-23 runner's success status — treat as trial
        // so silos provisioned before the status rename still get swept.
        if (c.status === 'trial' || c.status === 'live') {
          // Legacy 'live' docs predate trialEndsAt — backfill from liveAt so
          // the trial clock starts instead of stranding them forever.
          if (c.status === 'live' && !c.trialEndsAt) {
            const base = c.liveAt ? new Date(c.liveAt).getTime() : Date.now();
            await transition(
              id,
              { status: 'trial', trialEndsAt: Timestamp.fromMillis(base + 14 * DAY) },
              { at: new Date().toISOString(), type: 'trial.backfilled' },
            );
            continue;
          }
          const days = trialDaysLeft(c);
          if (days === null) continue;
          if (days === 3 && !alreadySent(c, 'trial.warn.t3')) {
            await sendMail(
              c.ownerEmail,
              `${c.displayName}: 3 days left on your trial`,
              `Your trial site ${c.siteUrl || ''} is live until ${c.trialEndsAt!.toDate().toISOString().slice(0, 10)}. Reply to keep it — otherwise it is suspended automatically.`,
            );
            await transition(id, {}, { at: new Date().toISOString(), type: 'trial.warn.t3' });
          } else if (days === 1 && !alreadySent(c, 'trial.warn.t1')) {
            await sendMail(
              c.ownerEmail,
              `${c.displayName}: last day of your trial`,
              `Tomorrow your site ${c.siteUrl || ''} goes offline. Your data is exported first and stays retrievable for 37 days — reply to keep the site.`,
            );
            await transition(id, {}, { at: new Date().toISOString(), type: 'trial.warn.t1' });
          } else if (days <= 0) {
            // export runs first (runner watches ctx.exportRequested + suspended)
            await transition(
              id,
              { ctx: { ...c.ctx, exportRequested: true } },
              { at: new Date().toISOString(), type: 'trial.export' },
            );
            await suspendSilo(id, c);
          }
        } else if (c.status === 'suspended' && c.suspendReason === 'trial_expired') {
          const age = Date.now() - (c.updatedAt?.toMillis() || Date.now());
          if (age >= 7 * DAY) await archiveSilo(id, c);
        } else if (c.status === 'archived') {
          const age = Date.now() - (c.updatedAt?.toMillis() || Date.now());
          if (age >= 30 * DAY) {
            await transition(
              id,
              { status: 'deleted', siteUrl: '', ctx: {} },
              { at: new Date().toISOString(), type: 'record.scrubbed' },
            );
          }
        }
      } catch (e) {
        logger.error(`sweep failed for ${id}`, { error: String(e).slice(0, 200) });
      }
    }
  },
);
