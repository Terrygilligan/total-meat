#!/usr/bin/env node
/**
 * Seed a brand's catalog into the emulator (default) or prod (--prod).
 * Reads brands/<brand>/seed.catalog.json — categories, products, zones,
 * settings, loyalty, promos. Adds counters, email templates, and 14 slots.
 *
 * Replaces the catalog: categories, products, deliveryZones, deliverySlots
 * and promos are deleted before seeding so re-runs don't accumulate.
 * Orders, users and staff docs are left untouched.
 *
 *   node scripts/seed-brand.mjs goliamo-vranovo
 *   node scripts/seed-brand.mjs goliamo-vranovo --prod   (needs CONFIRM=yes)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const [brandId, ...flags] = process.argv.slice(2);
if (!brandId) {
  console.error('usage: node scripts/seed-brand.mjs <brand-id> [--prod]');
  process.exit(1);
}
const prod = flags.includes('--prod');
if (prod) {
  console.error('--prod seeds the LIVE project. Re-run with CONFIRM=yes to proceed.');
  if (process.env.CONFIRM !== 'yes') process.exit(1);
} else if (!process.env.FIRESTORE_EMULATOR_HOST) {
  process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
}

const catalogPath = join('brands', brandId, 'seed.catalog.json');
const seed = JSON.parse(readFileSync(catalogPath, 'utf8'));

const initOpts = { projectId: process.env.GCLOUD_PROJECT || (prod ? brandId : 'total-meat') };
if (process.env.FIREBASE_ACCESS_TOKEN) {
  const accessToken = process.env.FIREBASE_ACCESS_TOKEN;
  initOpts.credential = {
    getAccessToken: async () => ({ access_token: accessToken, expires_in: 3599 }),
  };
}
initializeApp(initOpts);
const db = getFirestore();
const now = () => new Date().toISOString();

const settings = {
  id: 'shop',
  minOrderValue: 15,
  orderCutoffHour: 7,
  currency: 'EUR',
  showBgnDual: true,
  phoneVerificationRequired: true,
  estimatedToleranceNote: 'Крайната сума се изчислява по реално претегленото количество.',
  ...seed.settings,
  updatedAt: now(),
};

const emailTemplates = ['order_placed', 'order_confirmed', 'order_out_for_delivery', 'order_delivered'].map((id) => ({
  id,
  subject: `${id} — ${seed.settings?.shopName ?? brandId}`,
  bodyText: '…',
  updatedAt: now(),
}));

for (const coll of ['categories', 'products', 'deliveryZones', 'deliverySlots', 'promos']) {
  const docs = await db.collection(coll).listDocuments();
  for (let i = 0; i < docs.length; i += 400) {
    const del = db.batch();
    docs.slice(i, i + 400).forEach((d) => del.delete(d));
    await del.commit();
  }
}

const batch = db.batch();
for (const c of seed.categories) batch.set(db.doc(`categories/${c.id}`), c);
for (const p of seed.products) {
  const ref = db.collection('products').doc();
  batch.set(ref, { available: true, imageUrls: [], ...p, createdAt: now(), updatedAt: now() });
}
for (const [i, z] of seed.zones.entries()) batch.set(db.doc(`deliveryZones/zone${i + 1}`), z);
batch.set(db.doc('settings/shop'), settings);
batch.set(db.doc('settings/counters'), { orderNumber: 1000 });
batch.set(db.doc('loyaltyRules/main'), seed.loyaltyRules ?? { enabled: false });
for (const t of emailTemplates) batch.set(db.doc(`emailTemplates/${t.id}`), t);
for (const promo of seed.promos ?? []) {
  batch.set(db.collection('promos').doc(), { usedCount: 0, active: true, ...promo, createdAt: now() });
}

const windows = [
  { label: '10:00–14:00', startTime: '10:00', endTime: '14:00' },
  { label: '16:00–20:00', startTime: '16:00', endTime: '20:00' },
];
const zoneIds = seed.zones.map((_, i) => `zone${i + 1}`);
for (let d = 0; d < 7; d++) {
  const date = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  for (const w of windows) {
    batch.set(db.collection('deliverySlots').doc(), {
      date,
      windowLabel: w.label,
      startTime: w.startTime,
      endTime: w.endTime,
      zoneIds,
      capacity: 8,
      booked: 0,
      cutoffAt: `${date}T05:00:00.000Z`,
      active: true,
    });
  }
}

await batch.commit();
console.log(
  `Seeded ${brandId}: ${seed.categories.length} categories, ${seed.products.length} products, ` +
    `${seed.zones.length} zones, 14 slots, settings, loyalty, ${seed.promos?.length ?? 0} promo(s), templates.`,
);
process.exit(0);
