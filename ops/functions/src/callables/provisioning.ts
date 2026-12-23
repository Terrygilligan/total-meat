// Signup → provisioning entry points.
// startProvisioning: auth + verified email + Turnstile + concurrent cap.
// approveDesign: owner's ship/regenerate/preset decision on a generated theme.
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyTurnstile } from '../lib/turnstile.js';
import { clientsCol, countActive, getClient, transition } from '../lib/registry.js';
import { brevoKey } from '../lib/mail.js';
import { requireVerified } from '../lib/auth.js';
import { z } from 'zod';

const REGION = 'europe-west3';
const MAX_ACTIVE = 5; // concurrent provisioning/trial/active cap (v0)
const turnstileSecret = defineSecret('TURNSTILE_SECRET_KEY');

const SLUG_RE = /^[a-z][a-z0-9-]{2,28}[a-z0-9]$/;
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);

// Loose structural cap on client-supplied generated seeds — the full seed
// schema lives in the seed pipeline; this just rejects pathological payloads
// (it's the caller's own silo, but unbounded docs cost real write volume).
const seedLite = z
  .object({
    categories: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
    products: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
  })
  .passthrough();

interface StartData {
  displayName?: string;
  slug?: string;
  presetId?: string;
  brandJson?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  themeCss?: string;   // generated :root{} override block (describe path)
  seed?: Record<string, unknown>; // generated seed.catalog.json content
  turnstileToken?: string;
  design?: { kind: 'preset' | 'generate'; prompt?: string };
}

export const startProvisioning = onCall(
  { region: REGION, secrets: [turnstileSecret, brevoKey] },
  async (request) => {
    const uid = requireVerified(request);
    const email = String(request.auth?.token?.email || '');
    const data = (request.data || {}) as StartData;

    // Bot gate — server-side siteverify on the provisioning trigger.
    const ok = await verifyTurnstile(turnstileSecret.value(), data.turnstileToken || '', request.rawRequest?.ip);
    if (!ok) throw new HttpsError('permission-denied', 'bot check failed');

    const displayName = String(data.displayName || '').trim();
    if (!displayName) throw new HttpsError('invalid-argument', 'displayName required');
    const presetId = String(data.presetId || '').trim();
    if (!presetId) throw new HttpsError('invalid-argument', 'presetId required');

    const slug = slugify(data.slug || displayName);
    if (!SLUG_RE.test(slug))
      throw new HttpsError('invalid-argument', `bad slug "${slug}" — 4-30 chars, a-z0-9-`);

    if ((await countActive()) >= MAX_ACTIVE)
      throw new HttpsError('resource-exhausted', 'trial capacity reached — try again later');

    if (data.seed && !seedLite.safeParse(data.seed).success)
      throw new HttpsError('invalid-argument', 'seed payload rejected');

    // create() = atomic uniqueness on the slug doc id
    try {
      await clientsCol()
        .doc(slug)
        .create({
          slug,
          projectId: `${slug}-tm`,
          displayName,
          ownerUid: uid,
          ownerEmail: email,
          presetId,
          spec: {
            brandJson: data.brandJson || {},
            settings: data.settings || {},
            ...(data.themeCss ? { themeCss: data.themeCss.slice(0, 20_000) } : {}),
            ...(data.seed ? { seed: data.seed } : {}),
          },
          design: data.design || { kind: 'preset' },
          status: 'provisioning',
          provisioningStep: 'queued',
          lastError: null,
          events: [
            {
              at: new Date().toISOString(),
              type: 'provision.queued',
              detail: `preset=${presetId}`,
            },
          ],
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
    } catch (e) {
      if ((e as { code?: number }).code === 6)
        throw new HttpsError('already-exists', `slug "${slug}" is taken`);
      throw e;
    }
    return { clientId: slug, status: 'provisioning' };
  },
);

interface DesignData {
  clientId?: string;
  decision?: 'ship' | 'regenerate' | 'preset';
  presetId?: string;
}

export const approveDesign = onCall({ region: REGION }, async (request) => {
  const uid = requireVerified(request);
  const data = (request.data || {}) as DesignData;
  const id = String(data.clientId || '');
  const decision = data.decision;
  if (!id || !decision) throw new HttpsError('invalid-argument', 'clientId + decision required');

  const client = await getClient(id);
  if (!client) throw new HttpsError('not-found', id);
  if (client.data.ownerUid !== uid) throw new HttpsError('permission-denied', 'not your site');
  if (decision === 'preset' && !data.presetId)
    throw new HttpsError('invalid-argument', 'preset fallback needs presetId');

  await transition(
    id,
    {
      design: {
        kind: client.data.design?.kind || 'preset',
        ...client.data.design,
        decision,
        ...(decision === 'regenerate' ? { attempt: (client.data.design?.attempt || 0) + 1 } : {}),
        ...(decision === 'preset' ? { kind: 'preset' as const, stitchScreen: undefined } : {}),
      },
      ...(decision === 'preset' ? { presetId: data.presetId! } : {}),
    },
    { at: new Date().toISOString(), type: 'design.decision', detail: decision },
  );
  return { ok: true };
});
