#!/usr/bin/env node
/**
 * Flip `available` on products by Bulgarian name.
 * Default targets the Firestore emulator; --prod hits the live project.
 *
 *   node scripts/set-availability.mjs             # emulator
 *   node scripts/set-availability.mjs --prod      # live total-meat
 */
import { spawnSync } from 'node:child_process';

// Pork-only launch: seeded items that are NOT pork-derived stay hidden.
const OFF = ['Телешки стек', 'Телешко бонфиле', 'Цяло пиле', 'Пилешки бутчета', 'Агнешко печено месо'];
const ON = []; // add names here to re-enable later

const prod = process.argv.includes('--prod');
const base = prod
  ? 'https://firestore.googleapis.com/v1/projects/total-meat/databases/(default)/documents'
  : 'http://localhost:8080/v1/projects/total-meat/databases/(default)/documents';

const headers = { 'Content-Type': 'application/json' };
if (prod) {
  const token = spawnSync('gcloud.cmd', ['auth', 'print-access-token'], { encoding: 'utf8', shell: true }).stdout.trim();
  if (token.length < 50) { console.error('gcloud token failed — run `gcloud auth login`.'); process.exit(1); }
  headers.Authorization = `Bearer ${token}`;
} else {
  headers.Authorization = 'Bearer owner'; // emulator magic token bypasses rules
}

const list = await fetch(`${base}/products?pageSize=200`, { headers });
if (!list.ok) { console.error(`list: ${list.status} ${await list.text()}`); process.exit(1); }
const docs = (await list.json()).documents ?? [];

for (const doc of docs) {
  const name = doc.fields?.name?.mapValue?.fields?.bg?.stringValue;
  const available = OFF.includes(name) ? false : ON.includes(name) ? true : null;
  if (available === null) continue;
  const res = await fetch(`${base}/products/${doc.name.split('/').pop()}?updateMask.fieldPaths=available`, {
    method: 'PATCH', headers,
    body: JSON.stringify({ fields: { available: { booleanValue: available } } }),
  });
  console.log(`${res.ok ? 'OK ' : 'ERR'}  ${name} -> available=${available}${res.ok ? '' : '  ' + (await res.text())}`);
}
