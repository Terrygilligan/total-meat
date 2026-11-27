// Daily cost leak check - run first thing every session.
// Verifies no expensive resources exist in the `total-meat` Firebase project.
// Usage: node scripts/cost-check.mjs    (exit code 1 = something is costing money)
//
// Cost model for this project (adapted from compliance-audit-engine's cost-check):
//   - gen2 functions back onto Cloud Run services in europe-west3 — scale-to-zero
//     is the norm; min-instances > 0 or cpu-always-allocated is a leak
//   - Cloud Scheduler: exactly one expected job (dailySlotRollover)
//   - Artifact Registry: gcf-artifacts images (1-day cleanup policy set via
//     `firebase functions:artifacts:setpolicy`); flag if repo swells
//   - App Engine: the app must exist (Scheduler anchor) but NO services may be
//     deployed — an AE service with instances bills ~$30+/mo
//   - Redis / VPC connectors / Cloud SQL / GCE: must be empty — none belong here
import { spawnSync } from 'node:child_process';

const PROJECT = 'total-meat';
const REGION = 'europe-west3';
const EXPECTED_SCHEDULER = ['firebase-schedule-dailySlotRollover-europe-west3'];
const EXPECTED_RUN = /^(ssr-|)?[a-z]/; // functions v2 services share the function name

function gcloud(args) {
  const r = spawnSync('gcloud.cmd', [...args, '--project', PROJECT, '--format', 'json'], {
    encoding: 'utf8',
    shell: true,
  });
  if (r.error) return { err: r.error.message };
  if (r.status !== 0) return { err: (r.stderr || r.stdout || 'unknown error').trim() };
  try { return { data: JSON.parse(r.stdout || '[]') }; } catch { return { data: r.stdout.trim() }; }
}

let failures = 0;
function report(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + detail : ''}`);
  if (!ok) failures++;
}

function expectEmpty(name, result, describe) {
  if (result.err) {
    report(name, result.err.includes('SERVICE_DISABLED') || result.err.includes('API has not been used'),
      `check skipped/failed: ${result.err.split('\n')[0]}`);
    return;
  }
  const items = Array.isArray(result.data) ? result.data : [];
  report(name, items.length === 0,
    items.length === 0 ? 'none' : `FOUND: ${items.map(describe).join(', ')}`);
}

// 1. Redis: must be empty - smallest tier bills ~$40/mo
expectEmpty('Redis', gcloud(['redis', 'instances', 'list', '--region', REGION]),
  i => `${i.name.split('/').pop()} ${i.tier} ${i.memorySizeGb}GB`);

// 2. VPC connectors: must be empty (~$50+/mo idle - the classic leak)
expectEmpty('VPC connectors', gcloud(['compute', 'networks', 'vpc-access', 'connectors', 'list', '--region', REGION]),
  c => c.name.split('/').pop());

// 3. Cloud SQL: API disabled or zero instances
expectEmpty('Cloud SQL', gcloud(['sql', 'instances', 'list']), i => i.name);

// 4. GCE instances: must be empty
expectEmpty('GCE instances', gcloud(['compute', 'instances', 'list']), i => i.name);

// 5. Cloud Run services (backing the gen2 functions): all must scale to zero.
//    minScale > 0 or cpu-throttling=false bills idle instance time.
const run = gcloud(['run', 'services', 'list', '--region', REGION]);
if (run.err) {
  report('Cloud Run', false, `check failed: ${run.err.split('\n')[0]}`);
} else {
  const names = run.data.map(s => s.metadata.name);
  console.log(`INFO  Cloud Run - ${names.length} service(s) in ${REGION}`);
  for (const name of names) {
    const d = gcloud(['run', 'services', 'describe', name, '--region', REGION]);
    if (d.err) {
      report(`  ${name}`, false, `describe failed: ${d.err.split('\n')[0]}`);
      continue;
    }
    const ann = (((d.data.spec || {}).template || {}).metadata || {}).annotations || {};
    const minScale = ann['autoscaling.knative.dev/minScale'];
    const cpuAlways = ann['run.googleapis.com/cpu-throttling'] === 'false';
    report(`  ${name}`, !minScale && !cpuAlways,
      `${minScale ? `minScale=${minScale} (bills idle!) ` : ''}${cpuAlways ? 'cpu-always-allocated (bills idle!)' : ''}` || 'scale-to-zero');
  }
}

// 6. Cloud Scheduler: only the expected dailySlotRollover job may exist
const sched = gcloud(['scheduler', 'jobs', 'list', '--location', REGION]);
if (sched.err) {
  report('Scheduler jobs', false, `check failed: ${sched.err.split('\n')[0]}`);
} else {
  const names = sched.data.map(j => j.name.split('/').pop());
  const unexpected = names.filter(n => !EXPECTED_SCHEDULER.includes(n));
  report('Scheduler jobs', unexpected.length === 0,
    unexpected.length === 0 ? `${names.join(', ') || 'none'}` : `UNEXPECTED: ${unexpected.join(', ')}`);
}

// 7. App Engine: app must exist (Scheduler anchor) but zero deployed services.
//    A deployed AE service keeps instances running ~$30+/mo.
const ae = gcloud(['app', 'services', 'list']);
if (ae.err) {
  report('App Engine services', false, `check failed: ${ae.err.split('\n')[0]}`);
} else {
  report('App Engine services', ae.data.length === 0,
    ae.data.length === 0 ? 'none (app exists as Scheduler anchor)' :
      `FOUND: ${ae.data.map(s => s.id).join(', ')}`);
}

// 8. Artifact Registry: gcf-artifacts (function images). Cleanup policy deletes
//    images >1 day; flag if the repo swells past 2 GB.
const ar = gcloud(['artifacts', 'repositories', 'describe', 'gcf-artifacts', '--location', REGION]);
if (ar.err) {
  report('Image registry', true, `check skipped: ${ar.err.split('\n')[0]}`); // repo may not exist yet
} else {
  const gb = Number(ar.data.sizeBytes || 0) / 1e9;
  report('Image registry', gb < 2,
    `${gb.toFixed(2)} GB (cap 2 GB; cleanup policy deletes >1d old)`);
}

console.log('');
console.log(failures === 0
  ? 'ALL CLEAR - no billable resource leaks detected.'
  : `${failures} CHECK(S) FAILED - investigate before doing anything else.`);
console.log(`Actual spend: https://console.cloud.google.com/billing/reports?project=${PROJECT}`);
process.exit(failures === 0 ? 0 : 1);
