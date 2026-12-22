#!/usr/bin/env node
/**
 * E2E smoke test against the emulator suite (run via Windows node.exe):
 * zone check → list slots → place COD order (guest) → staff weigh → deliver.
 */
process.env.FIRESTORE_EMULATOR_HOST ??= 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= 'localhost:9099';
process.env.GCLOUD_PROJECT ??= 'total-meat';

import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
initializeApp({ projectId: 'total-meat' });
const db = getFirestore();

const FN = 'http://localhost:5001/total-meat/europe-west3';
const FS = 'http://localhost:8080/v1/projects/total-meat/databases/(default)/documents';
const AUTH = 'http://localhost:9099/identitytoolkit.googleapis.com/v1';

const pass = (name, ok, extra = '') =>
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);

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
  if (!res.ok || json.error) throw new Error(`${name}: ${json.error?.message ?? res.status}`);
  return json.result ?? json.data;
}

async function fsGet(path) {
  const res = await fetch(`${FS}/${path}`);
  if (!res.ok) throw new Error(`fsGet ${path}: ${res.status}`);
  return res.json();
}

const num = (f) => Number(f?.doubleValue ?? f?.integerValue ?? 0);
const str = (f) => f?.stringValue ?? '';

try {
  // 1. zone check
  const zone = await callable('checkZone', { locality: 'Павликени' });
  pass('checkZone Pavlikeni', zone.served === true && zone.zone?.name === 'Павликени');
  const zoneId = zone.zone.id;

  const noZone = await callable('checkZone', { locality: 'София' });
  pass('checkZone Sofia rejected', noZone.served === false);

  // 2. slots
  const { slots } = await callable('listSlots', { zoneId });
  pass('listSlots', slots.length > 0, `${slots.length} slots`);
  const slot = slots[0];

  // 3. fetch an available product from emulator REST (rules require the filter)
  const qRes = await fetch(`${FS}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'products' }],
        where: { fieldFilter: { field: { fieldPath: 'available' }, op: 'EQUAL', value: { booleanValue: true } } },
        limit: 50,
      },
    }),
  }).then((r) => r.json());
  // highest-priced product so the order clears every zone minimum
  const prodDocs = qRes.filter((e) => e.document);
  if (!prodDocs.length) throw new Error('no available products in catalog');
  const doc0 = prodDocs.reduce((a, b) =>
    num(a.document.fields.pricePerUnit) >= num(b.document.fields.pricePerUnit) ? a : b,
  ).document;
  const productId = doc0.name.split('/').pop();
  const price = num(doc0.fields.pricePerUnit);
  pass('catalog readable', !!productId && price > 0, `${productId} @ €${price}`);

  // Test store for franchise scoping — linking the zone makes the delivery
  // order below stamp storeId; the pickup order stamps it from the point.
  await db.doc('pickupPoints/point-test').set({
    name: { bg: 'Тест магазин', en: 'Test store' },
    address: 'ул. Тест 5',
    locality: 'Павликени',
    lat: 43.24,
    lng: 25.32,
    active: true,
    sortOrder: 0,
  });
  await db.doc(`deliveryZones/${zoneId}`).update({ pickupPointId: 'point-test' });

  // 4. guest placeOrder — qty sized to clear the €15 zone minimum
  const qty = Math.max(0.5, Math.ceil((20 / price) * 10) / 10);
  const placed = await callable('placeOrder', {
    items: [{ productId, requestedQty: qty }],
    zoneId,
    slotId: slot.id,
    address: { recipientName: 'Тест Тестов', phone: '+359888000111', street: 'ул. Тест 1', locality: 'Павликени' },
    customerName: 'Тест Тестов',
    phone: '+359888000111',
    promoCode: 'WELCOME10',
  });
  pass(
    'placeOrder guest + promo',
    !!placed.orderId && placed.orderNumber > 1000,
    `#${placed.orderNumber} est €${placed.totalEstimate}`,
  );

  // min-order rejection (zone2 needs €25)
  try {
    await callable('placeOrder', {
      items: [{ productId, requestedQty: 0.5 }],
      zoneId: 'zone2',
      slotId: slot.id,
      address: { recipientName: 'X', phone: '1', street: 'x', locality: 'Бяла' },
      customerName: 'X', phone: '1',
    });
    pass('min-order rejection', false);
  } catch (e) {
    pass('min-order rejection', /minimum|Minimum/.test(e.message), e.message.slice(0, 60));
  }

  // 5. staff user via auth emulator + owner perms via firestore REST
  let signUp = await fetch(`${AUTH}/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'owner@test.local', password: 'password1', returnSecureToken: true }),
  }).then((r) => r.json());
  if (signUp.error?.message === 'EMAIL_EXISTS') {
    signUp = await fetch(`${AUTH}/accounts:signInWithPassword?key=fake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@test.local', password: 'password1', returnSecureToken: true }),
    }).then((r) => r.json());
  }
  const uid = signUp.localId;
  const idToken = signUp.idToken;
  pass('auth emulator user', !!uid && !!idToken);

  // staff doc via admin SDK (rules deny client writes — as they should)
  await db.doc(`staff/${uid}`).set({
    uid, displayName: 'Owner', email: 'owner@test.local',
    permissions: ['owner'], active: true, createdAt: new Date().toISOString(),
  });

  // 6. staff flow: confirm → weighing → recordWeights → packed → out_for_delivery → delivered
  await callable('advanceStatus', { orderId: placed.orderId, to: 'confirmed' }, idToken);
  const w = await callable(
    'recordWeights',
    { orderId: placed.orderId, weights: [{ productId, actualQty: 0.55 }] },
    idToken,
  );
  pass('recordWeights', w.ok === true);

  const order = (await db.doc(`orders/${placed.orderId}`).get()).data();
  const discount = order.totals.discount;
  pass('promo discount recorded', discount > 0, `€${discount} off`);
  pass('delivery order storeId stamped', order.storeId === 'point-test', order.storeId);
  const lineActual = order.items[0].lineActual;
  const totalActual = order.totals.totalActual;
  // weighed 0.55 kg regardless of the requested qty
  pass(
    'weigh-in totals',
    Math.abs(lineActual - 0.55 * price) < 0.01 && totalActual > 0,
    `lineActual €${lineActual}, total €${totalActual}`,
  );

  for (const to of ['packed', 'out_for_delivery', 'delivered']) {
    await callable('advanceStatus', { orderId: placed.orderId, to }, idToken);
  }
  const final = (await db.doc(`orders/${placed.orderId}`).get()).data();
  pass('delivered', final.status === 'delivered');

  // audit written by staff callables
  const audit = await db.collection('auditLog').limit(20).get();
  pass('auditLog written', audit.size >= 4, `${audit.size} entries`);

  // 7. pickup order: tag the slot for the test store, place a pickup order.
  await db.doc(`deliverySlots/${slot.id}`).update({ pickupPointIds: ['point-test'] });
  const picked = await callable('placeOrder', {
    items: [{ productId, requestedQty: qty, note: 'накълцано' }],
    method: 'pickup',
    pickupPointId: 'point-test',
    slotId: slot.id,
    customerName: 'Тест Тестов',
    phone: '+359888000111',
  });
  const pOrder = (await db.doc(`orders/${picked.orderId}`).get()).data();
  pass(
    'pickup order',
    picked.orderNumber > 1000 &&
      pOrder.delivery.type === 'pickup' &&
      pOrder.delivery.pickupPoint?.id === 'point-test' &&
      pOrder.delivery.address === undefined &&
      pOrder.totals.deliveryFee === 0 &&
      pOrder.items[0].note === 'накълцано' &&
      pOrder.storeId === 'point-test',
    `#${picked.orderNumber} fee €${pOrder.totals.deliveryFee}`,
  );

  // 8. permission denial: unauthenticated recordWeights
  try {
    await callable('recordWeights', { orderId: placed.orderId, weights: [] });
    pass('unauth weigh denied', false);
  } catch {
    pass('unauth weigh denied', true);
  }

  // 9. franchise scoping: store-scoped staff see/act on only their store's orders
  let mgr = await fetch(`${AUTH}/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'manager@test.local', password: 'password1', returnSecureToken: true }),
  }).then((r) => r.json());
  if (mgr.error?.message === 'EMAIL_EXISTS') {
    mgr = await fetch(`${AUTH}/accounts:signInWithPassword?key=fake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'manager@test.local', password: 'password1', returnSecureToken: true }),
    }).then((r) => r.json());
  }
  const mgrToken = mgr.idToken;
  await db.doc(`staff/${mgr.localId}`).set({
    uid: mgr.localId,
    displayName: 'Store Mgr',
    email: 'manager@test.local',
    permissions: ['orders.view', 'orders.advance'],
    storeIds: ['point-test'],
    active: true,
    createdAt: new Date().toISOString(),
  });
  pass('scoped staff user', !!mgrToken);

  // A doc outside their store for negative checks.
  await db.doc('orders/order-other').set({
    orderNumber: 9999,
    customer: { uid: 'someone', displayName: 'Other', phone: '1', phoneVerified: false },
    items: [],
    status: 'placed',
    paymentMethod: 'cod',
    delivery: { type: 'delivery', slotId: 'x', slotLabel: '', slotDate: '2026-01-01' },
    storeId: 'other-store',
    totals: { subtotalEstimate: 0, deliveryFee: 0, discount: 0, loyaltyRedeemed: 0, totalEstimate: 0 },
    placedBy: 'customer',
    placedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    timeline: [],
  });

  const authQ = (body) =>
    fetch(`${FS}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}` },
      body: JSON.stringify(body),
    }).then((r) => r.json());

  // Scoped list (storeId filter present) → allowed.
  const scoped = await authQ({
    structuredQuery: {
      from: [{ collectionId: 'orders' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'storeId' },
          op: 'IN',
          value: { arrayValue: { values: [{ stringValue: 'point-test' }] } },
        },
      },
    },
  });
  const scopedDocs = Array.isArray(scoped) ? scoped.filter((e) => e.document) : [];
  pass('scoped list own store', scopedDocs.length >= 2, `${scopedDocs.length} orders`);

  // Unscoped list → rules deny the whole query for scoped staff.
  const unscoped = await authQ({ structuredQuery: { from: [{ collectionId: 'orders' }] } });
  pass('unscoped list denied', !!unscoped.error, unscoped.error?.status ?? '');

  // Single-doc reads: own store OK, other store denied.
  const ownRead = await fetch(`${FS}/orders/${picked.orderId}`, {
    headers: { Authorization: `Bearer ${mgrToken}` },
  });
  pass('scoped read own-store order', ownRead.ok, `${ownRead.status}`);
  const otherRead = await fetch(`${FS}/orders/order-other`, {
    headers: { Authorization: `Bearer ${mgrToken}` },
  });
  pass('scoped read other-store denied', !otherRead.ok, `${otherRead.status}`);

  // Callable enforcement: advanceStatus on another store's order is refused.
  try {
    await callable('advanceStatus', { orderId: 'order-other', to: 'confirmed' }, mgrToken);
    pass('scoped callable other-store denied', false);
  } catch (e) {
    pass('scoped callable other-store denied', /store/i.test(e.message), e.message.slice(0, 60));
  }

  // 10. GDPR Art. 17 erasure — customer with mixed order history.
  let cust = await fetch(`${AUTH}/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'erase-me@test.local', password: 'password1', returnSecureToken: true }),
  }).then((r) => r.json());
  if (cust.error?.message === 'EMAIL_EXISTS') {
    cust = await fetch(`${AUTH}/accounts:signInWithPassword?key=fake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'erase-me@test.local', password: 'password1', returnSecureToken: true }),
    }).then((r) => r.json());
  }
  const custUid = cust.localId;
  const custToken = cust.idToken;
  await db.doc(`users/${custUid}`).set({
    uid: custUid,
    displayName: 'Erase Me',
    phone: '+359888000222',
    phoneVerified: false,
    addresses: [],
    loyaltyPoints: 0,
    createdAt: new Date().toISOString(),
  });

  // Order A: staff places for this customer, then drives it to delivered.
  const ordA = await callable('orderOnBehalf', {
    items: [{ productId, requestedQty: qty }],
    zoneId,
    slotId: slot.id,
    address: { recipientName: 'Erase Me', phone: '+359888000222', street: 'ул. Тест 1', locality: 'Павликени' },
    customerName: 'Erase Me',
    phone: '+359888000222',
    customerUid: custUid,
  }, idToken);
  await callable('advanceStatus', { orderId: ordA.orderId, to: 'confirmed' }, idToken);
  await callable('recordWeights', { orderId: ordA.orderId, weights: [{ productId, actualQty: 0.55 }] }, idToken);
  for (const to of ['packed', 'out_for_delivery', 'delivered']) {
    await callable('advanceStatus', { orderId: ordA.orderId, to }, idToken);
  }

  // Order B: placed then cancelled by the customer → full anonymization.
  const ordB = await callable('orderOnBehalf', {
    items: [{ productId, requestedQty: qty }],
    zoneId,
    slotId: slot.id,
    address: { recipientName: 'Erase Me', phone: '+359888000222', street: 'ул. Тест 1', locality: 'Павликени' },
    customerName: 'Erase Me',
    phone: '+359888000222',
    customerUid: custUid,
  }, idToken);
  await callable('cancelOrder', { orderId: ordB.orderId }, custToken);

  // Order C: still open → erasure must be blocked until it resolves.
  const ordC = await callable('orderOnBehalf', {
    items: [{ productId, requestedQty: qty }],
    zoneId,
    slotId: slot.id,
    address: { recipientName: 'Erase Me', phone: '+359888000222', street: 'ул. Тест 1', locality: 'Павликени' },
    customerName: 'Erase Me',
    phone: '+359888000222',
    customerUid: custUid,
  }, idToken);
  try {
    await callable('deleteAccount', {}, custToken);
    pass('erasure blocked by open order', false);
  } catch (e) {
    pass('erasure blocked by open order', /open order/i.test(e.message), e.message.slice(0, 60));
  }
  await callable('cancelOrder', { orderId: ordC.orderId }, custToken);

  // Self-service erasure.
  await callable('deleteAccount', {}, custToken);
  const gUser = await db.doc(`users/${custUid}`).get();
  pass('erasure deletes users doc', !gUser.exists);
  const gA = (await db.doc(`orders/${ordA.orderId}`).get()).data();
  pass(
    'delivered order snapshot retained, uid cut',
    gA.customer.uid === null &&
      gA.customer.displayName === 'Erase Me' &&
      gA.delivery.address?.street === 'ул. Тест 1' &&
      gA.status === 'delivered',
  );
  const gB = (await db.doc(`orders/${ordB.orderId}`).get()).data();
  pass(
    'cancelled order anonymized',
    gB.customer.uid === null &&
      gB.customer.displayName !== 'Erase Me' &&
      gB.customer.phone === '' &&
      gB.delivery.address === undefined,
  );
  const authGone = await getAuth().getUser(custUid).then(() => false).catch(() => true);
  pass('auth record deleted', authGone);
  const erasureAudit = await db
    .collection('auditLog')
    .where('action', '==', 'account.erasure')
    .get();
  pass('erasure audited', !erasureAudit.empty);

  // Staff-initiated erasure (off-app GDPR request via customers.manage).
  let cust2 = await fetch(`${AUTH}/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'erase-staff@test.local', password: 'password1', returnSecureToken: true }),
  }).then((r) => r.json());
  if (cust2.error?.message === 'EMAIL_EXISTS') {
    cust2 = await fetch(`${AUTH}/accounts:signInWithPassword?key=fake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'erase-staff@test.local', password: 'password1', returnSecureToken: true }),
    }).then((r) => r.json());
  }
  await db.doc(`users/${cust2.localId}`).set({
    uid: cust2.localId,
    displayName: 'Erase Staff',
    phone: '+359888000333',
    phoneVerified: false,
    addresses: [],
    loyaltyPoints: 0,
    createdAt: new Date().toISOString(),
  });
  await callable('deleteAccount', { uid: cust2.localId }, idToken);
  pass('staff erasure removes account', !(await db.doc(`users/${cust2.localId}`).get()).exists);

  // Unauthenticated erasure is refused.
  try {
    await callable('deleteAccount', {});
    pass('unauth erasure denied', false);
  } catch {
    pass('unauth erasure denied', true);
  }

  // 11. Jobs — postings, public applications, store scoping, retention purge.
  const j1 = await callable('upsertJob', {
    title: { bg: 'Тест месар', en: 'Test butcher' },
    location: { bg: 'Тест магазин', en: 'Test store' },
    pay: { bg: '1500 €', en: '€1500' },
    storeId: 'point-test',
    active: true,
    sortOrder: 0,
  }, idToken);
  pass('owner upsertJob', !!j1.id);

  // Public application (no auth token) — lands with a 6-month retention deadline.
  await callable('applyForJob', { jobId: j1.id, name: 'Кандидат Тестов', phone: '+359888000444' });
  const appQ = await db.collection('jobApplications').where('jobId', '==', j1.id).get();
  const appDoc = appQ.docs[0]?.data();
  pass(
    'public applyForJob lands with deleteAfter',
    !!appDoc &&
      appDoc.storeId === 'point-test' &&
      appDoc.status === 'new' &&
      typeof appDoc.deleteAfter === 'string' &&
      appDoc.deleteAfter > new Date().toISOString(),
  );
  const jobMail = await db.collection('mail').get();
  pass(
    'job notification mail queued with expiresAt',
    jobMail.docs.some((d) => typeof d.data().expiresAt === 'string'),
  );

  // Inactive postings refuse applications.
  await callable('upsertJob', { id: j1.id, active: false, title: { bg: 'x' }, location: { bg: 'x' }, pay: { bg: 'x' }, storeId: 'point-test' }, idToken);
  try {
    await callable('applyForJob', { jobId: j1.id, name: 'Late Applicant', phone: '123456' });
    pass('apply to inactive job denied', false);
  } catch (e) {
    pass('apply to inactive job denied', /no longer open/i.test(e.message), e.message.slice(0, 60));
  }
  await callable('upsertJob', { id: j1.id, active: true, title: { bg: 'x' }, location: { bg: 'x' }, pay: { bg: 'x' }, storeId: 'point-test' }, idToken);

  // Scoped staff: jobs.* is allowed for their own store only.
  await db.doc(`staff/${mgr.localId}`).update({
    permissions: ['orders.view', 'orders.advance', 'jobs.manage'],
  });
  const j2 = await callable('upsertJob', {
    title: { bg: 'Помощник', en: 'Assistant' },
    location: { bg: 'x', en: 'x' },
    pay: { bg: '1200 €', en: '€1200' },
    storeId: 'point-test',
  }, mgrToken);
  pass('scoped upsertJob own store', !!j2.id);
  try {
    await callable('upsertJob', { title: { bg: 'x' }, location: { bg: 'x' }, pay: { bg: 'x' }, storeId: 'other-store' }, mgrToken);
    pass('scoped upsertJob other store denied', false);
  } catch (e) {
    pass('scoped upsertJob other store denied', /store/i.test(e.message), e.message.slice(0, 60));
  }
  try {
    await callable('upsertJob', { title: { bg: 'x' }, location: { bg: 'x' }, pay: { bg: 'x' }, storeId: null }, mgrToken);
    pass('scoped upsertJob company-wide denied', false);
  } catch (e) {
    pass('scoped upsertJob company-wide denied', /store/i.test(e.message), e.message.slice(0, 60));
  }

  await callable('updateJobApplication', { id: appQ.docs[0].id, status: 'reviewed' }, idToken);
  const reviewedApp = (await db.doc(`jobApplications/${appQ.docs[0].id}`).get()).data();
  pass('updateJobApplication status', reviewedApp.status === 'reviewed');

  // Bulgaria PDPA Art. 25k — expired applications + notification mail purge.
  await db.doc('jobApplications/expired-app').set({
    jobId: j1.id,
    jobTitle: 'Old',
    name: 'Old Applicant',
    phone: '1',
    status: 'rejected',
    createdAt: new Date(Date.now() - 200 * 86400000).toISOString(),
    deleteAfter: new Date(Date.now() - 86400000).toISOString(),
  });
  const expiredMailRef = await db.collection('mail').add({
    to: 'old@x',
    message: { subject: 'x', text: 'x' },
    expiresAt: new Date(Date.now() - 86400000).toISOString(),
  });
  // Scheduled functions can't be invoked in the emulator suite (no Pub/Sub
  // emulator configured) — verify the purge queries select the right docs
  // instead (ISO-string `deleteAfter`/`expiresAt` comparisons are the part
  // that could silently no-op if the field type were wrong).
  const purgeQ = await db
    .collection('jobApplications')
    .where('deleteAfter', '<', new Date().toISOString())
    .get();
  pass(
    'retention query selects expired app only',
    purgeQ.docs.some((d) => d.id === 'expired-app') && purgeQ.size === 1,
  );
  const mailPurgeQ = await db
    .collection('mail')
    .where('expiresAt', '<', new Date().toISOString())
    .get();
  pass(
    'retention query selects expired mail',
    mailPurgeQ.docs.some((d) => d.id === expiredMailRef.id),
  );
  await db.doc('jobApplications/expired-app').delete();
  await expiredMailRef.delete();

  // 12. Variants + fixed-price (variableWeight:false) flow.
  const variantProduct = await callable(
    'upsertProduct',
    {
      categoryId: str(doc0.fields.categoryId),
      name: { bg: 'Вариант Тест', en: 'Variant Test' },
      pricePerUnit: 10,
      unit: 'piece',
      imageUrls: [],
      available: true,
      stockStatus: 'in_stock',
      tags: [],
      sortOrder: 99,
      bestFor: [],
      allergens: ['gluten', 'milk', 'nuts'],
      variants: [
        { id: 'v-small', name: { bg: 'Малък', en: 'Small' }, pricePerUnit: 8, available: true },
        { id: 'v-large', name: { bg: 'Голям', en: 'Large' }, pricePerUnit: 12, available: true },
        { id: 'v-gone', name: { bg: 'Няма', en: 'Gone' }, available: false },
      ],
    },
    idToken,
  );
  pass('upsert variant product', !!variantProduct.id);
  const vProdDoc = (await db.doc(`products/${variantProduct.id}`).get()).data();
  pass(
    'allergens persisted on product',
    Array.isArray(vProdDoc.allergens) && vProdDoc.allergens.length === 3,
    (vProdDoc.allergens ?? []).join(','),
  );

  const orderAddr = {
    recipientName: 'Вариант Тестов',
    phone: '+359888000555',
    street: 'ул. Тест 2',
    locality: 'Павликени',
  };
  const baseOrder = {
    zoneId,
    slotId: slot.id,
    address: orderAddr,
    customerName: 'Вариант Тестов',
    phone: '+359888000555',
  };

  // variantId required for a variants'd product
  try {
    await callable('placeOrder', {
      items: [{ productId: variantProduct.id, requestedQty: 2 }],
      ...baseOrder,
    });
    pass('variant required', false);
  } catch (e) {
    pass('variant required', /variant/i.test(e.message), e.message.slice(0, 60));
  }

  // unavailable variant rejected
  try {
    await callable('placeOrder', {
      items: [{ productId: variantProduct.id, variantId: 'v-gone', requestedQty: 2 }],
      ...baseOrder,
    });
    pass('unavailable variant rejected', false);
  } catch (e) {
    pass('unavailable variant rejected', /variant/i.test(e.message), e.message.slice(0, 60));
  }

  // variantId on a variant-less product rejected
  try {
    await callable('placeOrder', {
      items: [{ productId, variantId: 'v-small', requestedQty: 0.5 }],
      ...baseOrder,
    });
    pass('variantId on variant-less product rejected', false);
  } catch (e) {
    pass('variantId on variant-less product rejected', /variant/i.test(e.message), e.message.slice(0, 60));
  }

  // good variant order — snapshot name + variant price on the line
  const vOrd = await callable('placeOrder', {
    items: [{ productId: variantProduct.id, variantId: 'v-large', requestedQty: 3 }],
    ...baseOrder,
  });
  const vOrderDoc = (await db.doc(`orders/${vOrd.orderId}`).get()).data();
  const vLine = vOrderDoc.items[0];
  pass(
    'variant line snapshot',
    vLine.variantId === 'v-large' &&
      vLine.variantName === 'Голям' &&
      vLine.pricePerUnit === 12 &&
      Math.abs(vLine.lineEstimate - 36) < 0.01,
    `€${vLine.lineEstimate} @ ${vLine.variantName}`,
  );

  // variableWeight:false — confirmed→packed skips weighing; delivered auto-fills totals.
  await callable('updateSettings', { variableWeight: false }, idToken);
  try {
    await callable('advanceStatus', { orderId: vOrd.orderId, to: 'confirmed' }, idToken);
    try {
      await callable('advanceStatus', { orderId: vOrd.orderId, to: 'weighing' }, idToken);
      pass('weighing step denied when flag off', false);
    } catch {
      pass('weighing step denied when flag off', true);
    }
    await callable('advanceStatus', { orderId: vOrd.orderId, to: 'packed' }, idToken);
    await callable('advanceStatus', { orderId: vOrd.orderId, to: 'out_for_delivery' }, idToken);
    await callable('advanceStatus', { orderId: vOrd.orderId, to: 'delivered' }, idToken);
    const fixedDoc = (await db.doc(`orders/${vOrd.orderId}`).get()).data();
    pass(
      'fixed-price delivered auto-fills totals',
      fixedDoc.status === 'delivered' &&
        Math.abs(fixedDoc.totals.totalActual - fixedDoc.totals.totalEstimate) < 0.01 &&
        fixedDoc.items[0].actualQty === fixedDoc.items[0].requestedQty &&
        Math.abs(fixedDoc.items[0].lineActual - fixedDoc.items[0].lineEstimate) < 0.01,
      `total €${fixedDoc.totals.totalActual}`,
    );
    // delivered → returned (14-day withdrawal support)
    await callable('advanceStatus', { orderId: vOrd.orderId, to: 'returned' }, idToken);
    pass(
      'delivered → returned',
      (await db.doc(`orders/${vOrd.orderId}`).get()).data().status === 'returned',
    );
  } finally {
    await callable('updateSettings', { variableWeight: true }, idToken);
  }

  // orderingEnabled:false — catalog-only mode rejects orders server-side.
  await callable('updateSettings', { orderingEnabled: false }, idToken);
  try {
    try {
      await callable('placeOrder', {
        items: [{ productId, requestedQty: 0.5 }],
        ...baseOrder,
      });
      pass('ordering disabled rejects placeOrder', false);
    } catch (e) {
      pass('ordering disabled rejects placeOrder', /ordering|disabled/i.test(e.message), e.message.slice(0, 60));
    }
  } finally {
    await callable('updateSettings', { orderingEnabled: true }, idToken);
  }
  await callable('deleteProduct', { id: variantProduct.id }, idToken);

  console.log('\nE2E complete.');
} catch (e) {
  pass('FATAL', false, e.message);
  process.exit(1);
}
