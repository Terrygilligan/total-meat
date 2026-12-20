// Check Cloud Run invoker IAM for all gen2 function services in europe-west3.
// Uses the firebase-tools stored OAuth token (refresh -> access token).
// Usage: node scripts/check-run-iam.mjs [--fix]
//   --fix adds allUsers/roles/run.invoker to any service missing it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECT = 'total-meat';
const REGION = 'europe-west3';
const FIX = process.argv.includes('--fix');

function findTokenFile() {
  const candidates = [
    path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json'),
    path.join(process.env.APPDATA || '', 'configstore', 'firebase-tools.json'),
    path.join(process.env.XDG_CONFIG_HOME || '', 'configstore', 'firebase-tools.json'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function accessToken() {
  const f = findTokenFile();
  if (!f) throw new Error('firebase-tools.json not found — run firebase login');
  const { tokens } = JSON.parse(fs.readFileSync(f, 'utf8'));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: tokens.client_id || '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
      client_secret: tokens.client_secret || 'j9iVZfS8kkCEFUPaAeJV0sAi',
      refresh_token: tokens.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const j = await res.json();
  if (!j.access_token) throw new Error('token refresh failed: ' + JSON.stringify(j));
  return j.access_token;
}

const token = await accessToken();
const hdr = { Authorization: `Bearer ${token}` };

// list services in region
const listRes = await fetch(
  `https://run.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/services`,
  { headers: hdr }
);
const list = await listRes.json();
if (!list.services) {
  console.error('list failed:', JSON.stringify(list).slice(0, 500));
  process.exit(1);
}
console.log(`${list.services.length} services in ${REGION}\n`);

let bad = 0;
for (const svc of list.services) {
  const name = svc.name.split('/').pop();
  const base = `https://run.googleapis.com/v2/${svc.name}`;
  const polRes = await fetch(`${base}:getIamPolicy`, { headers: hdr });
  const pol = await polRes.json();
  const invoker = (pol.bindings || []).find((b) => b.role === 'roles/run.invoker');
  const publicOk = invoker && (invoker.members || []).includes('allUsers');
  const members = invoker ? invoker.members.join(',') : '(none)';
  console.log(`${publicOk ? 'OK ' : 'MISSING'}  ${name}  invoker=[${members}]`);
  if (!publicOk) {
    bad++;
    if (FIX) {
      const bindings = pol.bindings || [];
      if (invoker) invoker.members.push('allUsers');
      else bindings.push({ role: 'roles/run.invoker', members: ['allUsers'] });
      const setRes = await fetch(`${base}:setIamPolicy`, {
        method: 'POST',
        headers: { ...hdr, 'Content-Type': 'application/json' },
        body: JSON.stringify({ policy: { bindings, etag: pol.etag } }),
      });
      const setJ = await setRes.json();
      console.log(`      -> setIamPolicy ${setRes.ok ? 'OK' : 'FAILED ' + JSON.stringify(setJ).slice(0, 300)}`);
    }
  }
}
console.log(`\n${bad} service(s) missing allUsers invoker${FIX ? '' : ' — rerun with --fix to repair'}`);
