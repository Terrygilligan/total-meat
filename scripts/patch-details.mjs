#!/usr/bin/env node
/**
 * Patch product detail fields (origin/storageLife/cookingTips/bestFor) onto
 * existing docs — mirrors seed.mjs values. Emulator default, --prod for live.
 *
 *   node scripts/patch-details.mjs            # emulator
 *   node scripts/patch-details.mjs --prod     # live total-meat
 */
import { spawnSync } from 'node:child_process';

const IMG = 'https://firebasestorage.googleapis.com/v0/b/total-meat.firebasestorage.app/o/catalog%2Fproducts%2F';
const img = (f) => `${IMG}${f}?alt=media`;

const DETAILS = {
  'Свинска плешка': {
    imageUrls: [img('pleshka-s-kost-i-koja-500x500.jpg')],
    origin: { bg: 'Месарница Павликени — от местни ферми', en: 'Pavlikeni butcher — local farms' },
    storageLife: { bg: '0–4°C, до 3 дни', en: '0–4°C, up to 3 days' },
    cookingTips: { bg: 'Идеална за печене на фурна или скара — кожата става хрупкава при дълго печене.', en: 'Perfect for roasting or grilling — the skin crisps up over a slow cook.' },
    bestFor: ['roast', 'grill', 'slow_cook'],
  },
  'Свински ребра': {
    imageUrls: [img('svinski-gurdi-s-rebra-500x500.jpg')],
    origin: { bg: 'Месарница Павликени — от местни ферми', en: 'Pavlikeni butcher — local farms' },
    storageLife: { bg: '0–4°C, до 3 дни', en: '0–4°C, up to 3 days' },
    cookingTips: { bg: 'Най-добри на скара или във фурна с глазура — мариновайте поне 4 часа.', en: 'Best grilled or oven-glazed — marinate at least 4 hours.' },
    bestFor: ['grill', 'slow_cook'],
  },
  'Кайма смесена': { imageUrls: [img('kayma-500gr-500x500.jpg')], storageLife: { bg: '0–4°C, до 2 дни', en: '0–4°C, up to 2 days' }, bestFor: ['frying', 'grill'] },
  'Кебапчета (10 бр)': { imageUrls: [img('kebapp-500x500.jpg')], cookingTips: { bg: 'Печете на скара от двете страни по 4–5 минути.', en: 'Grill 4–5 minutes per side.' }, bestFor: ['grill'] },
  'Луканка домашна': { imageUrls: [img('lukanka-svinska-500x334.jpg')], storageLife: { bg: 'Хладно и сухо място', en: 'Cool, dry place' }, bestFor: ['curing'] },
};

const loc = (v) => ({ mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, s]) => [k, { stringValue: s }])) } });
const prod = process.argv.includes('--prod');
const base = prod
  ? 'https://firestore.googleapis.com/v1/projects/total-meat/databases/(default)/documents'
  : 'http://localhost:8080/v1/projects/total-meat/databases/(default)/documents';

const headers = { 'Content-Type': 'application/json' };
headers.Authorization = prod
  ? `Bearer ${spawnSync('gcloud.cmd', ['auth', 'print-access-token'], { encoding: 'utf8', shell: true }).stdout.trim()}`
  : 'Bearer owner';

const list = await fetch(`${base}/products?pageSize=200`, { headers });
if (!list.ok) { console.error(`list: ${list.status} ${await list.text()}`); process.exit(1); }
const docs = (await list.json()).documents ?? [];

for (const doc of docs) {
  const name = doc.fields?.name?.mapValue?.fields?.bg?.stringValue;
  const d = DETAILS[name];
  if (!d) continue;
  const fields = {};
  for (const k of ['origin', 'storageLife', 'cookingTips']) {
    if (d[k]) fields[k] = loc(d[k]);
  }
  if (d.bestFor) fields.bestFor = { arrayValue: { values: d.bestFor.map((v) => ({ stringValue: v })) } };
  if (d.imageUrls) fields.imageUrls = { arrayValue: { values: d.imageUrls.map((v) => ({ stringValue: v })) } };
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join('&');
  const res = await fetch(`${base}/products/${doc.name.split('/').pop()}?${mask}`, {
    method: 'PATCH', headers, body: JSON.stringify({ fields }),
  });
  console.log(`${res.ok ? 'OK ' : 'ERR'}  ${name}${res.ok ? '' : '  ' + (await res.text())}`);
}
