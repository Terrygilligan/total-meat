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
import { STEPS } from './index.mjs';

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

// clients/{id} on platform-ops via Firestore REST (same OAuth token).
function fsValue(v) {
  if (v == null) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fsValue(x)])) } };
}
export class FirestoreStore {
  constructor(clientId, opsProject = 'platform-ops-tm') {
    this.clientId = clientId;
    this.base = `https://firestore.googleapis.com/v1/projects/${opsProject}/databases/(default)/documents/clients/${clientId}`;
  }
  async checkpoint(step, extra = {}, ctx) {
    const fields = { provisioningStep: { stringValue: step }, lastError: { nullValue: null }, updatedAt: { timestampValue: new Date().toISOString() } };
    if (ctx) {
      const snap = Object.fromEntries(Object.entries(ctx).filter(([k, v]) => k !== 'log' && typeof v !== 'function'));
      fields.ctx = fsValue(snap);
    }
    for (const [k, v] of Object.entries(extra)) fields[k] = { stringValue: String(v) };
    await api(this.base + '?' + Object.keys(fields).map((f) => `updateMask.fieldPaths=${f}`).join('&'), {
      method: 'PATCH',
      body: { fields },
    });
  }
  async fail(step, err) {
    await api(this.base + '?updateMask.fieldPaths=lastError&updateMask.fieldPaths=failedStep', {
      method: 'PATCH',
      body: { fields: { lastError: { stringValue: String(err?.message || err).slice(0, 500) }, failedStep: { stringValue: step } } },
    }).catch(() => {});
  }
}

const ORDER = Object.keys(STEPS); // index.mjs exports STEPS as ordered map

export async function provision(ctx, store) {
  // hydrate ctx from the checkpointed snapshot so a resumed process has the
  // outputs of steps it skipped (webConfig, siteId, projectNumber, …)
  if (store.data?.ctx) Object.assign(ctx, store.data.ctx);
  const startIdx = store.data?.provisioningStep
    ? Math.min(ORDER.indexOf(store.data.provisioningStep) + 1, ORDER.length)
    : 0;
  const log = (m) => console.log(`[${ctx.projectId || ctx.slug}] ${m}`);
  ctx.log = ctx.log || log;
  ctx.log(`provisioning from step ${startIdx}/${ORDER.length} (${ORDER[startIdx] || 'done'})`);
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
  await store.checkpoint('done', { siteUrl: ctx.siteUrl || '' }, ctx);
  ctx.log('provisioning complete');
}
