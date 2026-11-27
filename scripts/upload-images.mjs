#!/usr/bin/env node
/**
 * Upload catalog images to Firebase Storage and wire product imageUrls.
 *
 *   node scripts/upload-images.mjs            # dry-run: prints the mapping
 *   node scripts/upload-images.mjs --apply    # uploads + patches prod products
 *
 * Auth: `gcloud auth print-access-token` (user OAuth, cloud-platform scope).
 * Uploads go to gs://total-meat.firebasestorage.app/catalog/products/ —
 * `catalog/**` is public-read per storage.rules, so token-free
 * firebasestorage.googleapis.com URLs work in <img src>.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const BUCKET = 'total-meat.firebasestorage.app';
const PREFIX = 'catalog/products';
const SRC = 'C:\\Users\\terry\\Desktop\\mymeatdeliveryapp\\assets\\images\\zmeatmarket_images';
const APPLY = process.argv.includes('--apply');

// product name.bg -> image filename in SRC
const MAP = {
  'Телешки стек': 'retail_ribeye_steak.jpg',
  'Телешко бонфиле': 'ribeye_steak.jpg',
  'Свинска плешка': 'pleshka-s-kost-i-koja-500x500.jpg',
  'Свински ребра': 'svinski-gurdi-s-rebra-500x500.jpg',
  'Кайма смесена': 'kayma-500gr-500x500.jpg',
  'Кебапчета (10 бр)': 'kebapp-500x500.jpg',
  'Луканка домашна': 'lukanka-svinska-500x334.jpg',
};

const token = spawnSync('gcloud.cmd', ['auth', 'print-access-token'], {
  encoding: 'utf8', shell: true,
}).stdout.trim();
if (!token || token.length < 50) {
  console.error('gcloud auth print-access-token failed — run `gcloud auth login` first.');
  process.exit(1);
}

const files = readdirSync(SRC).filter((f) =>
  /\.(jpe?g|png|webp)$/i.test(f) && !/^(2025|error|loading|logo)/i.test(f));
console.log(`Source: ${SRC} — ${files.length} usable images`);

// --- upload all usable images (future products can reuse them by URL) ---
async function upload(name) {
  const body = readFileSync(join(SRC, name));
  const res = await fetch(
    `https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(`${PREFIX}/${name}`)}`,
    { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body });
  if (!res.ok) throw new Error(`upload ${name}: ${res.status} ${await res.text()}`);
}

const url = (name) =>
  `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(`${PREFIX}/${name}`)}?alt=media`;

if (!APPLY) {
  console.log('\nDry run — mapping:');
  for (const [prod, img] of Object.entries(MAP)) {
    const ok = existsSync(join(SRC, img));
    console.log(`  ${ok ? 'OK ' : 'MISS'}  ${prod}  ->  ${img}`);
  }
  console.log(`\nWould upload ${files.length} images to gs://${BUCKET}/${PREFIX}/`);
  console.log('Re-run with --apply to execute.');
  process.exit(0);
}

if (process.argv.includes('--skip-upload')) {
  console.log('Skipping upload step (--skip-upload).');
} else {
  for (const f of files) {
    await upload(f);
    process.stdout.write('.');
  }
  console.log(`\nUploaded ${files.length} images.`);
}

// --- patch product docs via Firestore REST (admin SDK needs cert/ADC creds) ---
const FS = 'https://firestore.googleapis.com/v1/projects/total-meat/databases/(default)/documents';
const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const list = await fetch(`${FS}/products?pageSize=200`, { headers: auth });
if (!list.ok) throw new Error(`list products: ${list.status} ${await list.text()}`);
const docs = (await list.json()).documents ?? [];

let patched = 0;
for (const doc of docs) {
  const name = doc.fields?.name?.mapValue?.fields?.bg?.stringValue;
  const img = MAP[name];
  if (!img) { console.log(`  -- no image for ${name}`); continue; }
  const res = await fetch(
    `https://firestore.googleapis.com/v1/${doc.name}?updateMask.fieldPaths=imageUrls&updateMask.fieldPaths=updatedAt`,
    {
      method: 'PATCH', headers: auth,
      body: JSON.stringify({
        fields: {
          imageUrls: { arrayValue: { values: [{ stringValue: url(img) }] } },
          updatedAt: { stringValue: new Date().toISOString() },
        },
      }),
    });
  if (!res.ok) throw new Error(`patch ${name}: ${res.status} ${await res.text()}`);
  console.log(`  ++ ${name}  ->  ${img}`);
  patched++;
}
console.log(`Done — ${patched} product(s) updated.`);
