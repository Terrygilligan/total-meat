// Create a staff doc in prod (one-time bootstrap — owner can only be created
// this way or via console; setStaffPermissions cannot grant 'owner').
// Uses gcloud applicationDefault() creds — bypasses client-write rules.
// Usage: node scripts/create-owner-staff.mjs <uid> <email> <displayName>
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const [uid, email, displayName = ''] = process.argv.slice(2);
if (!uid || !email) {
  console.error('Usage: node scripts/create-owner-staff.mjs <uid> <email> <displayName>');
  process.exit(1);
}

initializeApp({ credential: applicationDefault(), projectId: 'total-meat' });
const db = getFirestore();

const ref = db.doc(`staff/${uid}`);
const existing = await ref.get();
if (existing.exists) {
  console.log('staff doc already exists:', JSON.stringify(existing.data()));
  process.exit(0);
}

await ref.set({
  uid,
  displayName,
  email,
  permissions: ['owner'],
  active: true,
  createdAt: new Date().toISOString(),
});

const check = await ref.get();
console.log('created:', JSON.stringify(check.data()));
