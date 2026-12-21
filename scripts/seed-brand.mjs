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
import { initializeApp, applicationDefault } from 'firebase-admin/app';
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
} else if (prod || process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  // Firestore client only accepts service-account or ADC — gcloud's
  // application_default_credentials.json covers this machine.
  initOpts.credential = applicationDefault();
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

const shop = seed.settings?.shopName ?? brandId;
const emailTemplates = [
  {
    id: 'order_placed',
    subject: { bg: `Поръчка получена — ${shop}`, en: `Order received — ${shop}` },
    bodyText: {
      bg: 'Благодарим! Поръчката ви е приета и скоро ще бъде потвърдена.',
      en: 'Thank you! Your order has been received and will be confirmed shortly.',
    },
  },
  {
    id: 'order_confirmed',
    subject: { bg: `Поръчката е потвърдена — ${shop}`, en: `Order confirmed — ${shop}` },
    bodyText: {
      bg: 'Поръчката ви е потвърдена и се приготвя.',
      en: 'Your order has been confirmed and is being prepared.',
    },
  },
  {
    id: 'order_out_for_delivery',
    subject: { bg: `Поръчката пътува към вас — ${shop}`, en: `Your order is on its way — ${shop}` },
    bodyText: {
      bg: 'Куриерът тръгна — очаквайте доставка в избрания интервал.',
      en: 'The courier has left — expect delivery within your chosen window.',
    },
  },
  {
    id: 'order_delivered',
    subject: { bg: `Доставена — ${shop}`, en: `Delivered — ${shop}` },
    bodyText: {
      bg: 'Благодарим за поръчката! Очакваме ви отново.',
      en: 'Thank you for your order! See you again soon.',
    },
  },
].map((t) => ({ ...t, updatedAt: now() }));

for (const coll of ['categories', 'products', 'deliveryZones', 'deliverySlots', 'pickupPoints', 'promos', 'jobs']) {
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
for (const [i, p] of (seed.pickupPoints ?? []).entries()) {
  batch.set(db.doc(`pickupPoints/point${i + 1}`), p);
}
batch.set(db.doc('settings/shop'), settings);
batch.set(db.doc('settings/counters'), { orderNumber: 1000 });
batch.set(db.doc('loyaltyRules/main'), seed.loyaltyRules ?? { enabled: false });
for (const t of emailTemplates) batch.set(db.doc(`emailTemplates/${t.id}`), t);
for (const promo of seed.promos ?? []) {
  batch.set(db.collection('promos').doc(), { usedCount: 0, active: true, ...promo, createdAt: now() });
}
for (const j of seed.jobs ?? []) {
  // `storeId` refers to the seeded pickupPoints ids (point1, point2, ...).
  batch.set(db.collection('jobs').doc(), { active: true, sortOrder: 0, ...j, createdAt: now() });
}

const windows = [
  { label: '10:00–14:00', startTime: '10:00', endTime: '14:00' },
  { label: '16:00–20:00', startTime: '16:00', endTime: '20:00' },
];
const zoneIds = seed.zones.map((_, i) => `zone${i + 1}`);
const pickupPointIds = (seed.pickupPoints ?? []).map((_, i) => `point${i + 1}`);
for (let d = 0; d < 7; d++) {
  const date = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  for (const w of windows) {
    batch.set(db.collection('deliverySlots').doc(), {
      date,
      windowLabel: w.label,
      startTime: w.startTime,
      endTime: w.endTime,
      zoneIds,
      ...(pickupPointIds.length ? { pickupPointIds } : {}),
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
    `${seed.zones.length} zones, ${seed.pickupPoints?.length ?? 0} pickup points, 14 slots, settings, loyalty, ${seed.promos?.length ?? 0} promo(s), templates.`,
);
process.exit(0);
