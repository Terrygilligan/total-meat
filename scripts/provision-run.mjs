#!/usr/bin/env node
/**
 * Provision runner — executes the checkpointed silo pipeline.
 *
 *   node scripts/provision-run.mjs --local '{"slug":"acme","presetId":"trades-service","ownerEmail":"a@b.c","displayName":"Acme"}'
 *     → provisions <slug>-tm end-to-end with FileStore checkpoints.
 *
 *   node scripts/provision-run.mjs --client <id> [--ops platform-ops-tm]
 *     → reads clients/<id> from the platform-ops registry, claims the lease,
 *       runs, writes checkpoints back to Firestore.
 *
 *   node scripts/provision-run.mjs --watch [--interval 20]
 *     → polls the registry for status=provisioning clients with a free lease
 *       and runs them one at a time (the beta "deploy runner").
 *
 * Retry/resume: re-running picks up at the last successful provisioningStep.
 */
import { FileStore, FirestoreStore, provision } from './provisioner/machine.mjs';
import { api } from './provisioner/lib/gcp.mjs';

const args = process.argv.slice(2);
const OPS_PROJECT = args.includes('--ops') ? args[args.indexOf('--ops') + 1] : 'platform-ops-tm';
const LEASE_MS = 15 * 60 * 1000;

function specFromLocal(json) {
  const s = JSON.parse(json);
  if (!s.slug) throw new Error('spec needs slug');
  return {
    slug: s.slug,
    projectId: s.projectId || `${s.slug}-tm`,
    siteId: s.siteId || s.slug,
    displayName: s.displayName || s.slug,
    ownerEmail: s.ownerEmail || '',
    presetId: s.presetId || null,
    preset: s.preset || {},
    maxInstances: s.maxInstances ?? 3,
  };
}

async function specFromRegistry(clientId) {
  const doc = await api(`https://firestore.googleapis.com/v1/projects/${OPS_PROJECT}/databases/(default)/documents/clients/${clientId}`);
  const f = doc.fields;
  const str = (k) => f[k]?.stringValue || '';
  return {
    slug: str('slug'),
    projectId: str('projectId'),
    siteId: str('siteId') || str('slug'),
    displayName: str('displayName'),
    ownerEmail: str('ownerEmail'),
    presetId: str('presetId') || null,
    preset: f.preset?.mapValue?.fields ? decodeFields(f.preset.mapValue.fields) : {},
    maxInstances: f.maxInstances?.integerValue ? Number(f.maxInstances.integerValue) : 3,
  };
}

function decodeFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = v.stringValue ?? v.booleanValue ?? (v.integerValue ? Number(v.integerValue) : undefined) ??
      (v.mapValue ? decodeFields(v.mapValue.fields) : undefined) ??
      (v.arrayValue ? (v.arrayValue.values || []).map((x) => x.stringValue ?? (x.mapValue ? decodeFields(x.mapValue.fields) : undefined)) : undefined);
  }
  return out;
}

async function claimLease(clientId) {
  const base = `https://firestore.googleapis.com/v1/projects/${OPS_PROJECT}/databases/(default)/documents/clients/${clientId}`;
  const exp = new Date(Date.now() + LEASE_MS).toISOString();
  await api(base + '?updateMask.fieldPaths=leaseExpiresAt&updateMask.fieldPaths=status', {
    method: 'PATCH',
    body: { fields: { leaseExpiresAt: { timestampValue: exp }, status: { stringValue: 'provisioning' } } },
  });
}

async function findWork() {
  // registry query: clients where status == 'provisioning'
  const q = await api(`https://firestore.googleapis.com/v1/projects/${OPS_PROJECT}/databases/(default)/documents:runQuery`, {
    method: 'POST',
    body: {
      structuredQuery: {
        from: [{ collectionId: 'clients' }],
        where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'provisioning' } } },
        limit: 1,
      },
    },
  });
  const hit = (q || []).find((r) => r.document);
  return hit ? hit.document.name.split('/').pop() : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (args.includes('--local')) {
  const ctx = specFromLocal(args[args.indexOf('--local') + 1]);
  const store = new FileStore(ctx.slug);
  await provision(ctx, store);
} else if (args.includes('--client')) {
  const id = args[args.indexOf('--client') + 1];
  const ctx = await specFromRegistry(id);
  await claimLease(id);
  await provision(ctx, new FirestoreStore(id, OPS_PROJECT));
} else if (args.includes('--watch')) {
  const interval = Number(args[args.indexOf('--interval') + 1] || 20) * 1000;
  console.log(`watching ${OPS_PROJECT} for provisioning clients (every ${interval / 1000}s)…`);
  for (;;) {
    try {
      const id = await findWork();
      if (id) {
        console.log(`claimed ${id}`);
        const ctx = await specFromRegistry(id);
        await claimLease(id);
        await provision(ctx, new FirestoreStore(id, OPS_PROJECT));
      } else {
        await sleep(interval);
      }
    } catch (e) {
      console.error('run failed:', e.message);
      await sleep(interval);
    }
  }
} else {
  console.error('usage: provision-run.mjs --local <json> | --client <id> | --watch');
  process.exit(1);
}
