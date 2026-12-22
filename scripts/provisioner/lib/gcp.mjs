// Shared GCP/Firebase REST helpers for the provisioner.
// Auth: firebase-tools stored OAuth token (refresh -> access), same pattern
// as scripts/check-run-iam.mjs. Works for firebase.googleapis.com,
// cloudresourcemanager, firestore, run, secretmanager, appengine,
// identitytoolkit, serviceusage, cloudbilling.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const REGION = 'europe-west3';
export const BILLING_ACCOUNT = 'billingAccounts/01670C-BAAF2E-8FBC8A'; // total-meat's

function findTokenFile() {
  const candidates = [
    path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json'),
    path.join(process.env.APPDATA || '', 'configstore', 'firebase-tools.json'),
    path.join(process.env.XDG_CONFIG_HOME || '', 'configstore', 'firebase-tools.json'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

export async function accessToken() {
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

let _token;
export async function api(url, { method = 'GET', body, raw = false } = {}) {
  _token = _token || (await accessToken());
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${_token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch { j = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`${method} ${url} -> ${res.status}: ${text.slice(0, 400)}`);
    err.status = res.status;
    err.body = j;
    throw err;
  }
  return raw ? text : j;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Poll a long-running operation (v1-style {name, done, response|error}).
export async function pollOperation(opName, { base = 'https://firebase.googleapis.com/v1/', tries = 60, intervalMs = 5000, label = 'op' } = {}) {
  const url = opName.startsWith('http') ? opName : base + opName;
  for (let i = 0; i < tries; i++) {
    const op = await api(url);
    if (op.done) {
      if (op.error) throw new Error(`${label} failed: ${JSON.stringify(op.error)}`);
      return op.response || op;
    }
    await sleep(intervalMs);
  }
  throw new Error(`${label} timed out after ${tries * intervalMs}ms`);
}

// Poll an arbitrary predicate until true (propagation waits).
export async function until(fn, { tries = 40, intervalMs = 3000, label = 'wait' } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      if (await fn()) return;
    } catch (e) { last = e; }
    await sleep(intervalMs);
  }
  throw new Error(`${label} timed out${last ? ' (last: ' + last.message + ')' : ''}`);
}
