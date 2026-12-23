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
import { FileStore, FirestoreStore, provision, runLifecycle, opsDb } from './provisioner/machine.mjs';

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
  const snap = await opsDb(OPS_PROJECT).collection('clients').doc(clientId).get();
  const f = snap.data() || {};
  return {
    slug: f.slug,
    projectId: f.projectId,
    siteId: f.siteId || f.slug,
    displayName: f.displayName,
    ownerEmail: f.ownerEmail,
    presetId: f.presetId || null,
    preset: f.spec || {},
    maxInstances: f.maxInstances ?? 3,
  };
}

async function claimLease(clientId) {
  await opsDb(OPS_PROJECT).collection('clients').doc(clientId).update({
    leaseExpiresAt: new Date(Date.now() + LEASE_MS),
    status: 'provisioning',
  });
}

async function findWork() {
  const snap = await opsDb(OPS_PROJECT)
    .collection('clients')
    .where('status', '==', 'provisioning')
    .limit(1)
    .get();
  return snap.empty ? null : snap.docs[0].id;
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
    let id = null;
    try {
      id = await findWork();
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
      // Fail closed: mark the client failed so the next poll doesn't
      // re-claim and loop forever on a wedged provision. A human (or a
      // retry callable) flips it back to 'provisioning' to retry.
      if (id) {
        await opsDb(OPS_PROJECT)
          .collection('clients')
          .doc(id)
          .update({ status: 'failed', leaseExpiresAt: null })
          .catch(() => {});
      }
      await sleep(interval);
    }
  }
} else if (args.includes('--teardown')) {
  // Teardown a silo — export → suspend → archive, checkpointed.
  //   --teardown <clientId>          registry-driven (statuses written back)
  //   --teardown --local <json>      direct on a spec (slug + projectId)
  if (args.includes('--local')) {
    const ctx = specFromLocal(args[args.indexOf('--local') + 1]);
    await runLifecycle(ctx, new FileStore(ctx.slug));
  } else {
    const id = args[args.indexOf('--teardown') + 1];
    const ctx = await specFromRegistry(id);
    ctx.slug = id;
    await runLifecycle(ctx, new FirestoreStore(id, OPS_PROJECT));
  }
} else {
  console.error('usage: provision-run.mjs --local <json> | --client <id> | --watch | --teardown <id|--local json>');
  process.exit(1);
}
