// Daily cost leak check - run first thing every session.
// Verifies no expensive resources exist in the brand Firebase projects.
// Usage: node scripts/cost-check.mjs [projectId ...]
//   (no args = every distinct firebaseProjectId across brands/*/brand.json)
//   exit code 1 = something is costing money
//
// Cost model per project (adapted from compliance-audit-engine's cost-check):
//   - gen2 functions back onto Cloud Run services in europe-west3 — scale-to-zero
//     is the norm; min-instances > 0 or cpu-always-allocated is a leak
//   - Cloud Scheduler: only the dailySlotRollover job is expected
//   - Artifact Registry: gcf-artifacts images (1-day cleanup policy set via
//     `firebase functions:artifacts:setpolicy`); flag if repo swells
//   - App Engine: the app must exist (Scheduler anchor) but NO services may be
//     deployed — an AE service with instances bills ~$30+/mo
//   - Redis / VPC connectors / Cloud SQL / GCE: must be empty — none belong here
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const REGION = 'europe-west3';
const EXPECTED_SCHEDULER = ['firebase-schedule-dailySlotRollover-europe-west3'];

function brandProjects() {
  const dir = 'brands';
  if (!existsSync(dir)) return [];
  const ids = new Set();
  for (const name of readdirSync(dir)) {
    if (name.startsWith('_')) continue;
    try {
      const p = JSON.parse(readFileSync(join(dir, name, 'brand.json'), 'utf8')).firebaseProjectId;
      if (p) ids.add(p);
    } catch { /* no brand.json — skip */ }
  }
  return [...ids];
}

const PROJECTS = process.argv.slice(2).length ? process.argv.slice(2) : brandProjects();
if (!PROJECTS.length) {
  console.error('No projects found — pass project ids as arguments.');
  process.exit(1);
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

function checkProject(PROJECT) {
  console.log(`\n=== ${PROJECT} ===`);
  const gcloud = (args) => {
    const r = spawnSync('gcloud.cmd', [...args, '--project', PROJECT, '--format', 'json'], {
      encoding: 'utf8',
      shell: true,
    });
    if (r.error) return { err: r.error.message };
    if (r.status !== 0) return { err: (r.stderr || r.stdout || 'unknown error').trim() };
    try { return { data: JSON.parse(r.stdout || '[]') }; } catch { return { data: r.stdout.trim() }; }
  };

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
      const minScale = Number(ann['autoscaling.knative.dev/minScale'] || 0);
      const cpuAlways = ann['run.googleapis.com/cpu-throttling'] === 'false';
      report(`  ${name}`, minScale === 0 && !cpuAlways,
        `${minScale > 0 ? `minScale=${minScale} (bills idle!) ` : ''}${cpuAlways ? 'cpu-always-allocated (bills idle!)' : ''}` || 'scale-to-zero');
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

  console.log(`  spend: https://console.cloud.google.com/billing/reports?project=${PROJECT}`);
}

for (const p of PROJECTS) checkProject(p);

console.log('');
console.log(failures === 0
  ? 'ALL CLEAR - no billable resource leaks detected.'
  : `${failures} CHECK(S) FAILED - investigate before doing anything else.`);
process.exit(failures === 0 ? 0 : 1);
