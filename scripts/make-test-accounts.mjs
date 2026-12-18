#!/usr/bin/env node
/** Create demo accounts + order history in the emulator suite. */
process.env.FIRESTORE_EMULATOR_HOST ??= 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= 'localhost:9099';
process.env.GCLOUD_PROJECT ??= 'total-meat';

import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
initializeApp({ projectId: 'total-meat' });
const db = getFirestore();
const auth = getAuth();

const FN = 'http://localhost:5001/total-meat/europe-west3';
const AUTH = 'http://localhost:9099/identitytoolkit.googleapis.com/v1';

async function callable(name, data, idToken) {
  const res = await fetch(`${FN}/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({ data }),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`${name}: ${JSON.stringify(json.error ?? json)}`);
  return json.result ?? json.data;
}

async function ensureUser(email, password) {
  let r = await fetch(`${AUTH}/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  }).then((x) => x.json());
  if (r.error?.message === 'EMAIL_EXISTS') {
    r = await fetch(`${AUTH}/accounts:signInWithPassword?key=fake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }).then((x) => x.json());
  }
  if (r.error) throw new Error(`auth ${email}: ${r.error.message}`);
  return { uid: r.localId, idToken: r.idToken };
}

// staff
const staff = await ensureUser('owner@test.local', 'password1');
await db.doc(`staff/${staff.uid}`).set({
  uid: staff.uid, displayName: 'Иван Собственик', email: 'owner@test.local',
  permissions: ['owner'], active: true, createdAt: new Date().toISOString(),
});

// customer + profile
const cust = await ensureUser('customer@test.local', 'password1');
// placeOrder requires verified email for email/password users — verify, then
// re-sign-in so the fresh ID token carries email_verified=true.
await auth.updateUser(cust.uid, { emailVerified: true });
cust.idToken = (await ensureUser('customer@test.local', 'password1')).idToken;
await db.doc(`users/${cust.uid}`).set({
  uid: cust.uid,
  displayName: 'Мария Тестова',
  email: 'customer@test.local',
  phone: '+359888123456',
  phoneVerified: true,
  loyaltyPoints: 45,
  createdAt: new Date().toISOString(),
  addresses: [
    { label: 'Дом', recipientName: 'Мария Тестова', phone: '+359888123456', street: 'ул. Раковска 12, ет. 3', locality: 'Павликени', postalCode: '5200' },
    { label: 'Работа', recipientName: 'Мария Тестова', phone: '+359888123456', street: 'ул. Свобода 4', locality: 'Павликени', postalCode: '5200' },
  ],
}, { merge: true });

// products + slots for orders
const prods = await db.collection('products').where('available', '==', true).limit(3).get();
const [p1, p2] = prods.docs.map((d) => ({ id: d.id, ...d.data() }));
const slots = await db.collection('deliverySlots').where('zoneIds', 'array-contains', 'zone1').get();
// Today's slots may already be past cutoff — pick the first future ones.
const usable = slots.docs
  .filter((d) => d.data().cutoffAt > new Date().toISOString())
  .sort((a, b) => (a.data().date + a.data().startTime).localeCompare(b.data().date + b.data().startTime));
const s1 = usable[0], s2 = usable[1] ?? usable[0];

const addr = {
  recipientName: 'Мария Тестова', phone: '+359888123456',
  street: 'ул. Раковска 12, ет. 3', locality: 'Павликени', postalCode: '5200',
};

// order 1: placed today
const o1 = await callable('placeOrder', {
  items: [
    { productId: p1.id, requestedQty: 1.5 },
    { productId: p2.id, requestedQty: 1 },
  ],
  zoneId: 'zone1', slotId: s1.id, address: addr,
  customerName: 'Мария Тестова', phone: '+359888123456',
}, cust.idToken);

// order 2: pushed to delivered so history has variety
const o2 = await callable('placeOrder', {
  items: [
    { productId: p1.id, requestedQty: 1 },
    { productId: p2.id, requestedQty: 1 },
  ],
  zoneId: 'zone1', slotId: s2.id, address: addr,
  customerName: 'Мария Тестова', phone: '+359888123456',
}, cust.idToken);

await callable('advanceStatus', { orderId: o2.orderId, to: 'confirmed' }, staff.idToken);
await callable('recordWeights', {
  orderId: o2.orderId,
  weights: [
    { productId: p1.id, actualQty: 1.05 },
    { productId: p2.id, actualQty: 0.95 },
  ],
}, staff.idToken);
for (const to of ['packed', 'out_for_delivery', 'delivered']) {
  await callable('advanceStatus', { orderId: o2.orderId, to }, staff.idToken);
}

console.log('Done.');
console.log('  CUSTOMER  customer@test.local / password1  → /profile, /orders');
console.log(`            orders placed: #${o1.orderNumber} (placed), #${o2.orderNumber} (delivered)`);
console.log('  STAFF     owner@test.local    / password1  → /admin');
