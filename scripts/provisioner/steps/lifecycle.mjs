// Lifecycle teardown steps — the retention loop the sweeper triggers.
// Guards (per design review):
//  1. Idempotent: every step checks live state first; ctx.lifecycle markers
//     make re-runs after timeouts/IAM hiccups safe.
//  2. Export-before-erasure: the dump lands on CONTROL-PLANE storage with a
//     sha256 + doc-count manifest and a 37-day bucket lifecycle (the PDPA
//     window) — verified before anything destructive runs.
//  3. Fail-closed: suspend verifies the site is gone; archive refuses to
//     delete a project without a verified export object.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { api, accessToken, REGION } from '../lib/gcp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const OPS_PROJECT = 'platform-ops-tm';
const ARCHIVE_BUCKET = 'platform-ops-tm-exports';
const EXPORT_TTL_DAYS = 37; // matches trial.archived → record.scrubbed window

const lifecycle = (ctx) => (ctx.lifecycle = ctx.lifecycle || {});

// ——— control-plane archive bucket ———

async function ensureArchiveBucket() {
  try {
    return await api(`https://storage.googleapis.com/storage/v1/b/${ARCHIVE_BUCKET}`);
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  return api(`https://storage.googleapis.com/storage/v1/b?project=${OPS_PROJECT}`, {
    method: 'POST',
    body: {
      name: ARCHIVE_BUCKET,
      location: 'EUROPE-WEST3',
      storageClass: 'STANDARD',
      // the PDPA boundary is mechanical, not a habit: objects self-delete
      lifecycle: { rule: [{ action: { type: 'Delete' }, condition: { age: EXPORT_TTL_DAYS } }] },
    },
  });
}

async function uploadObject(name, buf, contentType = 'application/json') {
  const token = await accessToken();
  const res = await fetch(
    `https://storage.googleapis.com/upload/storage/v1/b/${ARCHIVE_BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}`,
    { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType }, body: buf },
  );
  if (!res.ok) throw new Error(`upload ${name} -> ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function objectExists(name) {
  try {
    const o = await api(`https://storage.googleapis.com/storage/v1/b/${ARCHIVE_BUCKET}/o/${encodeURIComponent(name)}`);
    return o.name ? o : null;
  } catch {
    return null;
  }
}

// ——— steps ———

// Dump the silo's Firestore via backup-firestore.mjs, ship it + a manifest
// to the archive bucket, verify the object — all before anything suspends.
export async function exportSilo(ctx) {
  const L = lifecycle(ctx);
  if (L.exportPath && (await objectExists(L.exportPath))) {
    ctx.log(`export already archived (${L.exportPath})`);
    return;
  }
  const r = spawnSync(process.execPath, [join(root, 'scripts', 'backup-firestore.mjs'), '--prod'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, GCLOUD_PROJECT: ctx.projectId },
  });
  if (r.status !== 0) throw new Error(`backup-firestore ${ctx.projectId} failed (${r.status})`);

  const dumps = readdirSync(join(root, 'backups')).filter((f) => f.startsWith(ctx.projectId + '-'));
  const latest = dumps.sort().pop();
  if (!latest) throw new Error('backup produced no dump file');
  const buf = readFileSync(join(root, 'backups', latest));
  const dump = JSON.parse(buf.toString('utf8'));
  const docCounts = Object.fromEntries(
    Object.entries(dump.collections || {}).map(([k, v]) => [k, Object.keys(v || {}).length]),
  );
  const sha = createHash('sha256').update(buf).digest('hex');

  await ensureArchiveBucket();
  const base = `exports/${ctx.slug}/${latest}`;
  await uploadObject(base, buf);
  const manifest = {
    slug: ctx.slug,
    projectId: ctx.projectId,
    exportedAt: new Date().toISOString(),
    expiresAfterDays: EXPORT_TTL_DAYS,
    dumpObject: base,
    sha256: sha,
    bytes: buf.length,
    docCounts,
  };
  await uploadObject(base.replace(/\.json$/, '.manifest.json'), Buffer.from(JSON.stringify(manifest, null, 2)));

  // fail-closed: the export must be retrievable before teardown proceeds
  if (!(await objectExists(base))) throw new Error(`export object ${base} not visible after upload`);
  L.exportPath = base;
  L.exportSha = sha;
  L.exportDocs = docCounts;
  ctx.log(`export archived: ${base} (${buf.length}B sha:${sha.slice(0, 12)} docs:${JSON.stringify(docCounts)})`);
}

// Hosting off — the visible suspend. Idempotent: a gone site is success.
export async function suspendSilo(ctx) {
  const L = lifecycle(ctx);
  const siteUrl = `https://firebasehosting.googleapis.com/v1beta1/projects/${ctx.projectId}/sites/${ctx.siteId || ctx.slug}`;
  try {
    await api(siteUrl);
  } catch (e) {
    if (e.status === 404) {
      L.suspendedAt = L.suspendedAt || new Date().toISOString();
      ctx.log('hosting site already gone — suspended');
      return;
    }
    throw e;
  }
  await api(siteUrl, { method: 'DELETE' });
  // verify — fail-closed, don't trust the registry flip
  let gone = false;
  for (let i = 0; i < 12 && !gone; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    gone = (await api(siteUrl).then(() => false).catch((e) => e.status === 404));
  }
  if (!gone) throw new Error(`site ${ctx.siteId || ctx.slug} still exists after delete`);
  L.suspendedAt = new Date().toISOString();
  ctx.log('hosting site deleted — silo suspended');
}

// Project delete — gated on a VERIFIED export. Fail-closed by design:
// no export object, no deletion, ever.
export async function archiveSilo(ctx) {
  const L = lifecycle(ctx);
  if (!L.exportPath || !(await objectExists(L.exportPath))) {
    throw new Error(`refusing to delete ${ctx.projectId}: no verified export (exportPath=${L.exportPath || 'none'})`);
  }
  const pUrl = `https://cloudresourcemanager.googleapis.com/v1/projects/${ctx.projectId}`;
  let state = 'ACTIVE';
  try {
    state = (await api(pUrl)).lifecycleState;
  } catch (e) {
    if (e.status !== 404) throw e;
    state = 'DELETE_REQUESTED'; // 404 = already gone
  }
  if (state === 'ACTIVE') await api(pUrl, { method: 'DELETE' });
  L.projectDeleteRequestedAt = new Date().toISOString();
  ctx.log(`project ${ctx.projectId} deleted (30-day GCP reclamation window; export at ${L.exportPath})`);
}
