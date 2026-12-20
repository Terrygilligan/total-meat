#!/usr/bin/env node
/**
 * On-demand Firestore backup — dumps every collection (and subcollections) to a
 * local JSON file. Deliberately NOT the managed GCS export: a bucket kept around
 * for backups is standing cost, which breaks the scale-to-zero axiom. A local
 * JSON dump is free, and restore can be scripted from the same shape if needed.
 *
 *   node scripts/backup-firestore.mjs                          # emulator
 *   FIREBASE_ACCESS_TOKEN=<token> node scripts/backup-firestore.mjs --prod
 *   (FIREBASE_ACCESS_TOKEN: refresh token → access token, see AGENTS.md §5)
 *
 * Output: backups/<project>-<timestamp>.json  (gitignored)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const prod = process.argv.includes('--prod');
if (!prod && !process.env.FIRESTORE_EMULATOR_HOST) {
  process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
}
const projectId = process.env.GCLOUD_PROJECT || 'total-meat';

const initOpts = { projectId };
if (process.env.FIREBASE_ACCESS_TOKEN) {
  const accessToken = process.env.FIREBASE_ACCESS_TOKEN;
  initOpts.credential = {
    getAccessToken: async () => ({ access_token: accessToken, expires_in: 3599 }),
  };
} else if (prod || process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  initOpts.credential = applicationDefault();
}
initializeApp(initOpts);
const db = getFirestore();

async function dumpCollection(ref) {
  const out = {};
  const snap = await ref.get();
  for (const doc of snap.docs) {
    const data = doc.data();
    const subs = await doc.ref.listCollections();
    for (const sub of subs) {
      data[`~sub:${sub.id}`] = await dumpCollection(sub);
    }
    out[doc.id] = data;
  }
  return out;
}

const backup = {};
const roots = await db.listCollections();
for (const coll of roots) {
  console.log(`dumping ${coll.id} …`);
  backup[coll.id] = await dumpCollection(coll);
}

mkdirSync('backups', { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join('backups', `${projectId}-${stamp}.json`);
writeFileSync(file, JSON.stringify({ projectId, createdAt: new Date().toISOString(), collections: backup }, null, 2));
console.log(`\nWrote ${file} (${roots.length} root collections)`);
