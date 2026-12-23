import { readFileSync } from 'node:fs';
const cfg = JSON.parse(
  readFileSync('C:\\Users\\terry\\.config\\configstore\\firebase-tools.json', 'utf8'),
);
const r0 = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
    client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
    refresh_token: cfg.tokens.refresh_token,
    grant_type: 'refresh_token',
  }),
}).then((x) => x.json());
const at = r0.access_token || cfg.tokens.access_token;
const H = { Authorization: `Bearer ${at}` };
const P = 'platform-ops-tm';
const NUM = '866614126936';

// 1. functions: minInstances / service config
const fns = await fetch(
  `https://cloudfunctions.googleapis.com/v2/projects/${P}/locations/-/functions`,
  { headers: H },
).then((r) => r.json());
console.log('== functions ==');
for (const f of fns.functions || []) {
  const name = f.name.split('/').pop();
  const sc = f.serviceConfig || {};
  console.log(
    `  ${name}: minInstances=${sc.minInstanceCount ?? 'unset'}, max=${sc.maxInstanceCount ?? 'unset'}, availableCpu=${sc.availableCpu ?? '?'}`,
  );
}

// 2. AR repos + total size
const repos = await fetch(
  `https://artifactregistry.googleapis.com/v1/projects/${P}/locations/-/repositories`,
  { headers: H },
).then((r) => r.json());
console.log('== artifact registry ==');
for (const repo of repos.repositories || []) {
  const loc = repo.name.split('/')[3];
  const name = repo.name.split('/').pop();
  const files = await fetch(
    `https://artifactregistry.googleapis.com/v1/${repo.name}/files?pageSize=100`,
    { headers: H },
  ).then((r) => r.json());
  const bytes = (files.files || []).reduce((s, f) => s + Number(f.sizeBytes || 0), 0);
  console.log(`  ${loc}/${name}: ${(files.files || []).length} files, ${(bytes / 1e6).toFixed(1)} MB`);
}

// 3. secrets (count versions; free tier = 6 per BILLING ACCOUNT)
const secs = await fetch(
  `https://secretmanager.googleapis.com/v1/projects/${P}/secrets`,
  { headers: H },
).then((r) => r.json());
console.log('== secrets (platform-ops-tm) ==');
let vCount = 0;
for (const s of secs.secrets || []) {
  const vs = await fetch(`${'https://secretmanager.googleapis.com/v1/'}${s.name}/versions`, {
    headers: H,
  }).then((r) => r.json());
  const enabled = (vs.versions || []).filter((v) => v.state === 'ENABLED').length;
  vCount += enabled;
  console.log(`  ${s.name.split('/').pop()}: ${enabled} enabled versions`);
}

// 4. scheduler jobs
const jobs = await fetch(
  `https://cloudscheduler.googleapis.com/v1/projects/${P}/locations/europe-west3/jobs`,
  { headers: H },
).then((r) => r.json());
console.log('== scheduler ==');
for (const j of jobs.jobs || []) console.log(`  ${j.name.split('/').pop()} ${j.schedule}`);

// 5. app engine
const ae = await fetch(`https://appengine.googleapis.com/v1/apps/${P}`, { headers: H });
console.log('== app engine ==', ae.status);
