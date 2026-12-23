// Owner access bootstrap: the client's admin account on THEIR silo.
// Owner auth lives on platform-ops-tm — the silo is a separate Firebase
// project, so without this step a provisioned shop has nobody who can log
// into /admin. Idempotent: a retry after createUser succeeded picks up the
// existing user instead of dying on auth/email-already-exists.
import { randomBytes } from 'node:crypto';
import { applicationDefault, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

export async function createOwnerAccess(ctx) {
  const { slug, projectId, ownerEmail, displayName } = ctx;
  if (!ownerEmail) {
    ctx.log('no ownerEmail — skipping owner access (staff created by hand later)');
    return;
  }
  // Separate admin app per silo (the ops registry app is already initialized
  // under a different projectId in the runner process).
  const appName = `silo-${slug}`;
  const app = getApps().find((a) => a.name === appName) || initializeApp(
    { credential: applicationDefault(), projectId },
    appName,
  );
  const auth = getAuth(app);
  const db = getFirestore(app);

  let user;
  try {
    user = await auth.getUserByEmail(ownerEmail);
    ctx.log(`owner user exists (${user.uid})`);
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    user = await auth.createUser({
      email: ownerEmail,
      // random throwaway password — the owner sets their own via the reset
      // link; it only has to satisfy createUser's requirements.
      password: randomBytes(18).toString('base64url'),
      displayName,
      // verified on the ops side during signup — the silo doesn't re-prompt.
      emailVerified: true,
    });
    ctx.log(`owner user created (${user.uid})`);
  }

  // staff doc — 'owner' tier can only be granted by a privileged writer
  // (client-write rules deny it; setStaffPermissions rejects owner). .set is
  // deliberately unconditional: safe to re-run on provision retry.
  await db.doc(`staff/${user.uid}`).set({
    uid: user.uid,
    displayName: displayName || '',
    email: ownerEmail,
    permissions: ['owner'],
    active: true,
    createdAt: new Date().toISOString(),
  });
  ctx.ownerUid = user.uid;

  // One-shot setup link the dashboard surfaces (ctx snapshot → clients doc,
  // owner-read only). Firebase reset links expire ~1h — a convenience for
  // immediate onboarding; the silo's own /login "forgot password" is the
  // always-works fallback.
  ctx.ownerSetupUrl = await auth.generatePasswordResetLink(ownerEmail);
  ctx.log(`owner access ready (staff/${user.uid}, reset link issued)`);
}
