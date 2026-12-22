#!/usr/bin/env node
/**
 * Bootstrap the control plane: provision the platform-ops project itself
 * using the provisioner's own steps (dogfooding — same code path clients get).
 *
 *   node scripts/provision-platform-ops.mjs
 *
 * Runs: project → firebase → firestore(ew3) → billing → APIs → appengine →
 * secrets → hosting site "platform-ops" → web app config → auth.
 * The ops frontend/functions deploy separately once apps/ops exists.
 */
import { FileStore } from './provisioner/machine.mjs';
import { createProject, addFirebase, createFirestore, linkBilling, enableApis, enableCoreApis, createAppEngine } from './provisioner/steps/gcp-core.mjs';
import { writeSecrets } from './provisioner/steps/secrets.mjs';
import { createHostingSite, createWebApp, configureAuth } from './provisioner/steps/firebase-app.mjs';

const BOOT_STEPS = {
  createProject,
  addFirebase,
  enableCoreApis,
  createFirestore,
  linkBilling,
  enableApis,
  createAppEngine,
  writeSecrets,
  createHostingSite,
  createWebApp,
  configureAuth,
};

const ctx = {
  projectId: 'platform-ops-tm',   // "platform-ops" may be taken — suffix keeps it namespaced
  slug: 'platform-ops',
  siteId: 'platform-ops',
  displayName: 'Platform Ops',
  log: (m) => console.log(`[platform-ops] ${m}`),
};

const store = new FileStore('platform-ops');
const ORDER = Object.keys(BOOT_STEPS);
const startIdx = store.data.provisioningStep
  ? Math.min(ORDER.indexOf(store.data.provisioningStep) + 1, ORDER.length)
  : 0;
ctx.log(`bootstrap from step ${startIdx}/${ORDER.length}`);
for (let i = startIdx; i < ORDER.length; i++) {
  const name = ORDER[i];
  try {
    await BOOT_STEPS[name](ctx);
    await store.checkpoint(name);
  } catch (err) {
    await store.fail(name, err);
    ctx.log(`FAILED at ${name}: ${err.message}`);
    process.exit(1);
  }
}
await store.checkpoint('done', { siteUrl: `https://${ctx.siteId}.web.app` });
ctx.log('platform-ops provisioned');
console.log('\nwebConfig (for apps/ops/src/lib/firebase.ts):');
console.log(JSON.stringify(ctx.webConfig, null, 2));
