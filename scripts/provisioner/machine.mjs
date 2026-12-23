// Checkpointed provisioning state machine.
// Runs the ordered STEPS against a client spec; every completed step writes
// provisioningStep + clears lastError through a pluggable store. A retry
// resumes at the last successful step — no half-baked silos on retry.
//
// Stores:
//   FileStore      — .provision-state/<id>.json (bootstrap + local testing)
//   FirestoreStore — clients/{id} on platform-ops (the real registry path)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { api } from './lib/gcp.mjs';
import { STEPS, LIFECYCLE_STEPS } from './index.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const stateDir = join(root, '.provision-state');

export class FileStore {
  constructor(id) {
    mkdirSync(stateDir, { recursive: true });
    this.path = join(stateDir, `${id}.json`);
    this.data = existsSync(this.path) ? JSON.parse(readFileSync(this.path, 'utf8')) : { events: [] };
  }
  checkpoint(step, extra = {}, ctx) {
    // ctx snapshot persists step outputs (webConfig, siteId, …) across
    // process restarts — resume can't recompute what a skipped step produced.
    const ctxSnapshot = ctx ? Object.fromEntries(Object.entries(ctx).filter(([k, v]) => k !== 'log' && typeof v !== 'function')) : undefined;
    this.data = { ...this.data, provisioningStep: step, lastError: null, ctx: ctxSnapshot, ...extra };
    writeFileSync(this.path, JSON.stringify(this.data, null, 2));
  }
  fail(step, err) {
    this.data = { ...this.data, lastError: String(err?.message || err), failedStep: step };
    writeFileSync(this.path, JSON.stringify(this.data, null, 2));
  }
}

// clients/{id} on platform-ops via firebase-admin (ADC). Registry rules deny
// all client-side writes — the runner is a privileged actor, not a user.
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

let _db;
export function opsDb(opsProject = 'platform-ops-tm') {
  if (!_db) {
    if (!getApps().length) initializeApp({ credential: applicationDefault(), projectId: opsProject });
    _db = getFirestore();
  }
  return _db;
}

export class FirestoreStore {
  constructor(clientId, opsProject = 'platform-ops-tm') {
    this.clientId = clientId;
    this.ref = opsDb(opsProject).collection('clients').doc(clientId);
  }
  async load() {
    const snap = await this.ref.get();
    this.data = snap.exists ? snap.data() : {};
    return this.data;
  }
  async checkpoint(step, extra = {}, ctx) {
    const patch = { provisioningStep: step, lastError: null, updatedAt: FieldValue.serverTimestamp(), ...extra };
    if (ctx) {
      // JSON round-trip drops undefined fields — Firestore rejects them
      const snap = Object.fromEntries(Object.entries(ctx).filter(([k, v]) => k !== 'log' && typeof v !== 'function'));
      patch.ctx = JSON.parse(JSON.stringify(snap));
    }
    await this.ref.update(patch);
    this.data = { ...this.data, ...patch };
  }
  async fail(step, err) {
    await this.ref
      .update({ lastError: String(err?.message || err).slice(0, 500), failedStep: step })
      .catch(() => {});
  }
}

const ORDER = Object.keys(STEPS); // index.mjs exports STEPS as ordered map

export async function provision(ctx, store) {
  // hydrate ctx from the checkpointed snapshot so a resumed process has the
  // outputs of steps it skipped (webConfig, siteId, projectNumber, …)
  if (store.load) await store.load();
  if (store.data?.ctx) Object.assign(ctx, store.data.ctx);
  const startIdx = store.data?.provisioningStep === 'done'
    ? ORDER.length
    : store.data?.provisioningStep
      ? Math.min(ORDER.indexOf(store.data.provisioningStep) + 1, ORDER.length)
      : 0;
  const log = (m) => console.log(`[${ctx.projectId || ctx.slug}] ${m}`);
  ctx.log = ctx.log || log;
  // Stamp the repo SHA the silo is built from — fleet drift becomes a
  // registry query (clients where ctx.platformVersion < current).
  if (!ctx.platformVersion) {
    const { spawnSync } = await import('node:child_process');
    const { join, dirname } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const r = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' });
    ctx.platformVersion = (r.stdout || '').trim() || 'unknown';
  }
  ctx.log(`provisioning from step ${startIdx}/${ORDER.length} (${ORDER[startIdx] || 'done'}) @ ${ctx.platformVersion}`);
  for (let i = startIdx; i < ORDER.length; i++) {
    const name = ORDER[i];
    try {
      await STEPS[name](ctx);
      await store.checkpoint(name, {}, ctx);
    } catch (err) {
      await store.fail(name, err);
      ctx.log(`FAILED at ${name}: ${err.message}`);
      throw err;
    }
  }
  // Flip the registry out of 'provisioning' and release the lease — without
  // this, the watcher's status='provisioning' query re-claims a live silo
  // and re-runs the whole pipeline forever. Status 'trial' (not 'live') —
  // the sweeper only advances 'trial' docs and countActive caps
  // provisioning/trial/active; 'live' would strand the lifecycle AND dodge
  // the cap. trialEndsAt seeds the 14-day trial clock the sweeper warns on.
  const liveAt = new Date();
  await store.checkpoint(
    'done',
    {
      siteUrl: ctx.siteUrl || '',
      status: 'trial',
      liveAt: liveAt.toISOString(),
      trialEndsAt: new Date(liveAt.getTime() + 14 * 24 * 3600 * 1000),
      leaseExpiresAt: null,
    },
    ctx,
  );
  ctx.log('provisioning complete');
}

// Teardown pipeline — export → suspend → archive. Same checkpoint/resume
// contract as provision(): safe to re-run, refuses to skip the export gate.
export async function runLifecycle(ctx, store) {
  if (store.load) await store.load();
  if (store.data?.ctx) Object.assign(ctx, store.data.ctx);
  const ORDER = Object.keys(LIFECYCLE_STEPS);
  const startIdx = store.data?.lifecycleStep
    ? Math.min(ORDER.indexOf(store.data.lifecycleStep) + 1, ORDER.length)
    : 0;
  ctx.log = ctx.log || ((m) => console.log(`[${ctx.projectId || ctx.slug}] ${m}`));
  ctx.log(`lifecycle from step ${startIdx}/${ORDER.length} (${ORDER[startIdx] || 'done'})`);
  for (let i = startIdx; i < ORDER.length; i++) {
    const name = ORDER[i];
    try {
      await LIFECYCLE_STEPS[name](ctx);
      // lifecycleStep rides inside the checkpoint so FileStore persists it
      // too — otherwise a local teardown can't resume past a restart.
      const extra = {
        lifecycleStep: name,
        ...(name === 'suspendSilo' ? { status: 'suspended', suspendReason: 'trial_expired' } : {}),
        ...(name === 'archiveSilo' ? { status: 'archived' } : {}),
      };
      await store.checkpoint(`lifecycle:${name}`, extra, ctx);
    } catch (err) {
      await store.fail(`lifecycle:${name}`, err);
      ctx.log(`FAILED at ${name}: ${err.message}`);
      throw err;
    }
  }
  ctx.log('lifecycle complete — silo gone, export retained');
}
