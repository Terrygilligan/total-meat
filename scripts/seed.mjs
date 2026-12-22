#!/usr/bin/env node
/**
 * Seed the total-meat backend. Runs against the Firestore emulator by default;
 * pass --prod + GOOGLE_APPLICATION_CREDENTIALS to seed the real project.
 *
 *   FIRESTORE_EMULATOR_HOST=localhost:8080 GCLOUD_PROJECT=total-meat node scripts/seed.mjs
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const prod = process.argv.includes('--prod');
if (!prod && !process.env.FIRESTORE_EMULATOR_HOST) {
  // Default to the local emulator when invoked directly (Windows node from WSL
  // doesn't inherit bash env vars).
  process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
}
if (prod) {
  console.error('--prod seeds the LIVE project. Re-run with CONFIRM=yes to proceed.');
  if (process.env.CONFIRM !== 'yes') process.exit(1);
}

const initOpts = { projectId: process.env.GCLOUD_PROJECT || 'total-meat' };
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
const now = () => new Date().toISOString();

const categories = [
  { id: 'beef', name: { bg: 'Телешко', en: 'Beef' }, slug: 'beef', sortOrder: 0, active: true },
  { id: 'pork', name: { bg: 'Свинско', en: 'Pork' }, slug: 'pork', sortOrder: 1, active: true },
  { id: 'chicken', name: { bg: 'Пилешко', en: 'Chicken' }, slug: 'chicken', sortOrder: 2, active: true },
  { id: 'lamb', name: { bg: 'Агнешко', en: 'Lamb' }, slug: 'lamb', sortOrder: 3, active: true },
  { id: 'minced', name: { bg: 'Кайма и кебапчета', en: 'Minced & Grill' }, slug: 'minced', sortOrder: 4, active: true },
  { id: 'cured', name: { bg: 'Трайни колбаси', en: 'Cured' }, slug: 'cured', sortOrder: 5, active: true },
];

const products = [
  // Pork-only launch: non-pork items seeded but unavailable.
  { categoryId: 'beef', name: { bg: 'Телешки стек', en: 'Beef steak' }, description: { bg: 'Отлежал стек, се че на поръчка', en: 'Aged steak, cut to order' }, pricePerUnit: 24.9, unit: 'kg', avgPackKg: 0.6, stepKg: 0.2, minOrderKg: 0.3, stockStatus: 'in_stock', tags: ['grill'], sortOrder: 0, available: false },
  { categoryId: 'beef', name: { bg: 'Телешко бонфиле', en: 'Beef tenderloin' }, pricePerUnit: 39.9, unit: 'kg', avgPackKg: 0.4, stepKg: 0.2, minOrderKg: 0.2, stockStatus: 'cut_to_order', tags: ['premium'], sortOrder: 1, available: false },
  { categoryId: 'pork', name: { bg: 'Свинска плешка', en: 'Pork shoulder' }, description: { bg: 'Прясна плешка от местни ферми — за печене и скара', en: 'Fresh shoulder from local farms — for roasting and grilling' }, pricePerUnit: 12.9, unit: 'kg', avgPackKg: 1.2, stepKg: 0.5, minOrderKg: 0.5, stockStatus: 'in_stock', tags: ['bbq'], sortOrder: 2,
    origin: { bg: 'Месарница Павликени — от местни ферми', en: 'Pavlikeni butcher — local farms' },
    storageLife: { bg: '0–4°C, до 3 дни', en: '0–4°C, up to 3 days' },
    cookingTips: { bg: 'Идеална за печене на фурна или скара — кожата става хрупкава при дълго печене.', en: 'Perfect for roasting or grilling — the skin crisps up over a slow cook.' },
    bestFor: ['roast', 'grill', 'slow_cook'] },
  { categoryId: 'pork', name: { bg: 'Свински ребра', en: 'Pork ribs' }, description: { bg: 'Месести ребра за скара и бавно печене', en: 'Meaty ribs for the grill or slow cooking' }, pricePerUnit: 10.9, unit: 'kg', avgPackKg: 1.0, stepKg: 0.5, minOrderKg: 0.5, stockStatus: 'in_stock', tags: ['bbq'], sortOrder: 3,
    origin: { bg: 'Месарница Павликени — от местни ферми', en: 'Pavlikeni butcher — local farms' },
    storageLife: { bg: '0–4°C, до 3 дни', en: '0–4°C, up to 3 days' },
    cookingTips: { bg: 'Най-добри на скара или във фурна с глазура — мариновайте поне 4 часа.', en: 'Best grilled or oven-glazed — marinate at least 4 hours.' },
    bestFor: ['grill', 'slow_cook'] },
  { categoryId: 'chicken', name: { bg: 'Цяло пиле', en: 'Whole chicken' }, pricePerUnit: 7.9, unit: 'piece', avgPackKg: 1.4, stepKg: 1, minOrderKg: 1, stockStatus: 'in_stock', tags: [], sortOrder: 4, available: false },
  { categoryId: 'chicken', name: { bg: 'Пилешки бутчета', en: 'Chicken thighs' }, pricePerUnit: 8.4, unit: 'kg', avgPackKg: 0.8, stepKg: 0.4, minOrderKg: 0.4, stockStatus: 'in_stock', tags: [], sortOrder: 5, available: false },
  { categoryId: 'lamb', name: { bg: 'Агнешко печено месо', en: 'Lamb leg' }, pricePerUnit: 21.9, unit: 'kg', avgPackKg: 1.5, stepKg: 0.5, minOrderKg: 0.5, stockStatus: 'low', tags: ['roast'], sortOrder: 6, available: false },
  { categoryId: 'minced', name: { bg: 'Кайма смесена', en: 'Mixed mince' }, description: { bg: 'Свинско-телешка кайма, смляна на място', en: 'Pork-beef mince, ground fresh in-house' }, pricePerUnit: 11.9, unit: 'kg', avgPackKg: 0.5, stepKg: 0.25, minOrderKg: 0.25, stockStatus: 'in_stock', tags: [], sortOrder: 7,
    storageLife: { bg: '0–4°C, до 2 дни', en: '0–4°C, up to 2 days' },
    bestFor: ['frying', 'grill'] },
  { categoryId: 'minced', name: { bg: 'Кебапчета (10 бр)', en: 'Kebapcheta (10 pc)' }, description: { bg: 'Класически кебапчета, овалчвани на ръка', en: 'Classic kebapcheta, shaped by hand' }, pricePerUnit: 9.9, unit: 'piece', avgPackKg: 0.7, stepKg: 1, minOrderKg: 1, stockStatus: 'in_stock', tags: ['grill'], sortOrder: 8,
    cookingTips: { bg: 'Печете на скара от двете страни по 4–5 минути.', en: 'Grill 4–5 minutes per side.' },
    bestFor: ['grill'] },
  { categoryId: 'cured', name: { bg: 'Луканка домашна', en: 'Lukanka' }, description: { bg: 'Домашно узряла луканка — плътна и ароматна', en: 'Traditionally matured lukanka — firm and aromatic' }, pricePerUnit: 18.9, unit: 'kg', avgPackKg: 0.4, stepKg: 0.2, minOrderKg: 0.2, stockStatus: 'in_stock', tags: ['cured'], sortOrder: 9,
    storageLife: { bg: 'Хладно и сухо място', en: 'Cool, dry place' },
    bestFor: ['curing'] },
];

// Pavlikeni town + surrounding villages (Veliko Tarnovo province).
const zones = [
  {
    name: 'Павликени',
    localities: ['Павликени'],
    postalCodes: ['5200'],
    deliveryFee: 0,
    minOrderValue: 15,
    daysOfWeek: [],
    active: true,
    sortOrder: 0,
  },
  {
    name: 'Околни села',
    localities: ['Бяла', 'Сухиндол', 'Долна Липница', 'Върбица', 'Батак', 'Сломер', 'Димча', 'Михалци'],
    postalCodes: [],
    deliveryFee: 2.5,
    minOrderValue: 25,
    daysOfWeek: [],
    active: true,
    sortOrder: 1,
  },
];

const settings = {
  id: 'shop',
  shopName: 'Total Meat',
  phone: '+359 00 000 0000',
  email: 'orders@total-meat.web.app',
  minOrderValue: 15,
  orderCutoffHour: 7,
  currency: 'EUR',
  showBgnDual: true,
  phoneVerificationRequired: true,
  variableWeight: true,
  legal: {
    companyName: 'Тотал Мийт ЕООД',
    eik: '200000000',
    vatNo: 'BG200000000',
    address: 'гр. Павликени, обл. Велико Търново',
  },
  estimatedToleranceNote: 'Крайната сума се изчислява по реално претегленото количество.',
  updatedAt: now(),
};

const loyaltyRules = { earnPerEuro: 1, pointValueEur: 0.05, minRedeemPoints: 100, enabled: true };

// Job postings — pay is required (EU Pay Transparency Directive).
const jobs = [
  {
    title: { bg: 'Майстор-месар', en: 'Master butcher' },
    location: { bg: 'Централен цех — Павликени', en: 'Central workshop — Pavlikeni' },
    pay: { bg: '1800–2400 € бруто + ваучери за храна', en: '€1800–2400 gross + meal vouchers' },
    schedule: { bg: 'Смени 06:00–14:00 / 14:00–22:00, 2 почивни дни', en: 'Shifts 06:00–14:00 / 14:00–22:00, 2 days off' },
    description: { bg: 'Транжиране на свинско и телешко, работа с пила и ножове. Опит при месопреработка — предимство.', en: 'Pork and beef butchery, band saw and knife work. Meat-processing experience preferred.' },
    active: true,
    sortOrder: 0,
  },
  {
    title: { bg: 'Продавач-касиер', en: 'Sales assistant' },
    location: { bg: 'Магазин — Павликени', en: 'Store — Pavlikeni' },
    pay: { bg: '1200–1500 € бруто', en: '€1200–1500 gross' },
    schedule: { bg: 'Две смени, почивен ден в седмицата', en: 'Two shifts, weekly day off' },
    description: { bg: 'Обслужване на клиенти, каса, поддържане на витрина.', en: 'Customer service, till, display maintenance.' },
    active: true,
    sortOrder: 1,
  },
];

const emailTemplates = [
  {
    id: 'order_placed',
    subject: { bg: 'Поръчка получена — Total Meat', en: 'Order received — Total Meat' },
    bodyText: {
      bg: 'Благодарим! Поръчката ви е приета и скоро ще бъде потвърдена.',
      en: 'Thank you! Your order has been received and will be confirmed shortly.',
    },
  },
  {
    id: 'order_confirmed',
    subject: { bg: 'Поръчката е потвърдена — Total Meat', en: 'Order confirmed — Total Meat' },
    bodyText: {
      bg: 'Поръчката ви е потвърдена и се приготвя.',
      en: 'Your order has been confirmed and is being prepared.',
    },
  },
  {
    id: 'order_out_for_delivery',
    subject: { bg: 'Поръчката пътува към вас — Total Meat', en: 'Your order is on its way — Total Meat' },
    bodyText: {
      bg: 'Куриерът тръгна — очаквайте доставка в избрания интервал.',
      en: 'The courier has left — expect delivery within your chosen window.',
    },
  },
  {
    id: 'order_delivered',
    subject: { bg: 'Доставена — Total Meat', en: 'Delivered — Total Meat' },
    bodyText: {
      bg: 'Благодарим за поръчката! Очакваме ви отново.',
      en: 'Thank you for your order! See you again soon.',
    },
  },
];

async function seed() {
  const batch = db.batch();

  for (const c of categories) batch.set(db.doc(`categories/${c.id}`), c);
  for (const p of products) {
    const ref = db.collection('products').doc();
    batch.set(ref, { available: true, ...p, imageUrls: [], createdAt: now(), updatedAt: now() });
  }
  for (const [i, z] of zones.entries()) batch.set(db.doc(`deliveryZones/zone${i + 1}`), z);
  batch.set(db.doc('settings/shop'), settings);
  batch.set(db.doc('settings/counters'), { orderNumber: 1000 });
  batch.set(db.doc('loyaltyRules/main'), loyaltyRules);
  for (const t of emailTemplates) batch.set(db.doc(`emailTemplates/${t.id}`), { ...t, updatedAt: now() });
  batch.set(db.collection('promos').doc(), {
    code: 'WELCOME10', kind: 'percent', value: 10, minOrderValue: 20,
    usedCount: 0, active: true, createdAt: now(),
  });
  for (const [i, j] of jobs.entries()) {
    batch.set(db.doc(`jobs/job${i + 1}`), { ...j, createdAt: now() });
  }

  // Delivery slots for the next 7 days, two windows.
  const windows = [
    { label: '10:00–14:00', startTime: '10:00', endTime: '14:00' },
    { label: '16:00–20:00', startTime: '16:00', endTime: '20:00' },
  ];
  for (let d = 0; d < 7; d++) {
    const date = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    for (const w of windows) {
      const ref = db.collection('deliverySlots').doc();
      batch.set(ref, {
        date,
        windowLabel: w.label,
        startTime: w.startTime,
        endTime: w.endTime,
        zoneIds: ['zone1', 'zone2'],
        capacity: 8,
        booked: 0,
        cutoffAt: `${date}T05:00:00.000Z`,
        active: true,
      });
    }
  }

  await batch.commit();
  console.log('Seeded: 6 categories, 10 products, 2 zones, 14 slots, settings, loyalty, promo, 2 jobs, templates.');
}

seed().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
