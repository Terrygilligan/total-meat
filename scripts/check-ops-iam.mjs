// Audits platform-ops-tm gen2 services: allUsers invoker binding on the
// public callables + OPTIONS→204 preflight. dailyClientSweep is
// scheduler-invoked — MISSING allUsers there is by design.
// Run: node scripts/check-ops-iam.mjs
import { readFileSync } from 'node:fs';
const cfg = JSON.parse(
  readFileSync('C:\\Users\\terry\\.config\\configstore\\firebase-tools.json', 'utf8'),
);
let at = cfg.tokens.access_token;
if (!cfg.tokens.expires_at || cfg.tokens.expires_at < Date.now() + 120_000) {
  // firebase-tools OAuth client (public values from firebase-tools source)
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
      client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
      refresh_token: cfg.tokens.refresh_token,
      grant_type: 'refresh_token',
    }),
  }).then((x) => x.json());
  if (!r.access_token) throw new Error('token refresh failed');
  at = r.access_token;
}
const P = 'platform-ops-tm';
const REGION = 'europe-west3';
const fns = ['startProvisioning', 'approveDesign', 'requestExport', 'dailyClientSweep', 'generateSiteDraft'];

for (const fn of fns) {
  // Cloud Run service name = lowercase function name
  const svc = fn.toLowerCase();
  // 1. IAM policy on the run service
  const iam = await fetch(
    `https://run.googleapis.com/v2/projects/${P}/locations/${REGION}/services/${svc}:getIamPolicy`,
    { headers: { Authorization: `Bearer ${at}` } },
  ).then((r) => r.json());
  const invoker = (iam.bindings || []).find((b) => b.role === 'roles/run.invoker');
  const scheduled = fn === 'dailyClientSweep';
  const allUsers = invoker?.members?.includes('allUsers')
    ? 'allUsers ✓'
    : scheduled
      ? 'scheduler-only (ok)'
      : 'MISSING allUsers';
  // 2. OPTIONS preflight to the callable URL
  const url = `https://${REGION}-${P}.cloudfunctions.net/${fn}`;
  const opt = await fetch(url, { method: 'OPTIONS' });
  const want = scheduled ? '403 expected' : `${opt.status}`;
  console.log(`${fn.padEnd(20)} invoker:${allUsers}  OPTIONS→${want}`);
}
