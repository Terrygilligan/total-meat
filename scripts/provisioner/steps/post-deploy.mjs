// Post-deploy steps: seed catalog, owner claim field, IAM invoker repair,
// artifact cleanup policy, trial maxInstances cap.
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { api, until, REGION } from '../lib/gcp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// Seed via the existing seed-brand script (admin SDK, ADC on this machine).
// GCLOUD_PROJECT=<silo pid> targets the new project.
export async function seedBrand(ctx) {
  const { slug, projectId } = ctx;
  const seedPath = join(root, 'brands', slug, 'seed.catalog.json');
  // spec.seed (generated catalog from the describe-my-business path) wins
  // over both the scaffolded file and the preset fallback.
  if (ctx.preset?.seed) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(seedPath, JSON.stringify(ctx.preset.seed, null, 2) + '\n');
    ctx.log('generated seed applied');
  }
  if (!existsSync(seedPath)) {
    // fall back to the preset's seed if the brand folder lacks one
    const presetSeed = join(root, 'presets', ctx.presetId || '', 'seed.catalog.json');
    if (!existsSync(presetSeed)) { ctx.log('no seed catalog — skipping'); return; }
    const { copyFileSync } = await import('node:fs');
    copyFileSync(presetSeed, seedPath);
  }
  const r = spawnSync(process.execPath, [join(root, 'scripts', 'seed-brand.mjs'), slug, '--prod'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, CONFIRM: 'yes', GCLOUD_PROJECT: projectId },
  });
  if (r.status !== 0) throw new Error(`seed-brand ${slug} failed (${r.status})`);
  // stamp the settings twins + owner claim field the seed doesn't know about
  await api(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/settings/shop?updateMask.fieldPaths=ownerEmail&updateMask.fieldPaths=orderingEnabled&updateMask.fieldPaths=variableWeight`,
    {
      method: 'PATCH',
      body: {
        fields: {
          ownerEmail: { stringValue: ctx.ownerEmail || '' },
          orderingEnabled: { booleanValue: ctx.preset?.settings?.orderingEnabled !== false },
          variableWeight: { booleanValue: ctx.preset?.settings?.variableWeight !== false },
        },
      },
    }
  );
  ctx.log(`seeded ${slug} + settings twins (ownerEmail=${ctx.ownerEmail})`);
}

export async function fixIam(ctx) {
  const { projectId } = ctx;
  const r = spawnSync(process.execPath, [join(root, 'scripts', 'check-run-iam.mjs'), '--fix'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, GCP_PROJECT: projectId },
  });
  // check-run-iam is hardcoded to total-meat — for silos do the REST pass inline:
  if (r.status !== 0) ctx.log('check-run-iam wrapper failed; running inline IAM repair');
  const list = await api(`https://run.googleapis.com/v2/projects/${projectId}/locations/${REGION}/services`);
  for (const svc of list.services || []) {
    const name = svc.name.split('/').pop();
    if (name.startsWith('firebase-schedule-')) continue; // scheduled fns bind invoker to compute SA — expected
    const pol = await api(`https://run.googleapis.com/v2/${svc.name}:getIamPolicy`, { method: 'POST', body: {} }).catch(() => ({}));
    const has = (pol.bindings || []).some((b) => b.role === 'roles/run.invoker' && (b.members || []).includes('allUsers'));
    if (!has) {
      const bindings = [...(pol.bindings || []), { role: 'roles/run.invoker', members: ['allUsers'] }];
      await api(`https://run.googleapis.com/v2/${svc.name}:setIamPolicy`, { method: 'POST', body: { policy: { bindings } } });
      ctx.log(`iam fix: ${name} → allUsers invoker`);
    }
  }
  ctx.log('invoker IAM verified');
}

// Trial cap: maxInstanceCount on every service (post-deploy REST, no code change).
// Cloud Run v2 rejects updateMask PATCHes on scaling with a spurious
// ALREADY_EXISTS revision conflict — must GET the service, strip read-only
// fields, and send the full body back.
const SVC_READ_ONLY = [
  'name', 'uid', 'generation', 'createTime', 'updateTime', 'deleteTime',
  'creator', 'lastModifier', 'latestCreatedRevision', 'latestReadyRevision',
  'observedGeneration', 'conditions', 'terminalCondition', 'etag',
  'reconciling', 'urls', 'uri', 'satisfiesPzs', 'traffic', 'trafficStatuses',
];
export async function capInstances(ctx) {
  const { projectId, maxInstances = 3 } = ctx;
  const list = await api(`https://run.googleapis.com/v2/projects/${projectId}/locations/${REGION}/services`);
  const base = `https://run.googleapis.com/v2`;
  let capped = 0, failed = 0;
  for (const svc of list.services || []) {
    const url = `${base}/${svc.name}`;
    const full = await api(url);
    if (full.template?.scaling?.maxInstanceCount === maxInstances) { capped++; continue; }
    for (const f of SVC_READ_ONLY) delete full[f];
    delete full.template?.name;
    delete full.template?.revision;
    full.template = { ...full.template, scaling: { ...(full.template?.scaling || {}), maxInstanceCount: maxInstances } };
    await api(url, { method: 'PATCH', body: full })
      .then(() => capped++)
      .catch((e) => { failed++; ctx.log(`cap ${svc.name.split('/').pop()}: ${String(e.message).slice(0, 120)}`); });
  }
  ctx.log(`maxInstances=${maxInstances} on ${capped} services${failed ? `, ${failed} FAILED` : ''}`);
  if (failed) throw new Error(`capInstances: ${failed} services not capped`);
}

export async function setArPolicy(ctx) {
  const { projectId } = ctx;
  const fb = 'C:\\\\Users\\\\terry\\\\AppData\\\\Roaming\\\\npm\\\\node_modules\\\\firebase-tools\\\\lib\\\\bin\\\\firebase.js';
  const r = spawnSync(process.execPath, [fb, 'functions:artifacts:setpolicy', '--location', REGION, '--days', '1', '--project', projectId, '--non-interactive'], {
    stdio: 'inherit',
  });
  if (r.status !== 0) ctx.log('AR setpolicy failed (retry later — cosmetic)');
  else ctx.log('AR cleanup policy set');
}

export async function verifyLive(ctx) {
  const { siteId } = ctx;
  await until(async () => {
    const res = await fetch(`https://${siteId}.web.app/`);
    return res.ok;
  }, { tries: 30, intervalMs: 5000, label: `${siteId}.web.app live` });
  ctx.siteUrl = `https://${siteId}.web.app`;
  ctx.log(`LIVE: ${ctx.siteUrl}`);
}
