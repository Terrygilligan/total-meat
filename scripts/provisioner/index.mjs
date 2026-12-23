// Ordered provisioning steps — the manual DEPLOY.md path, checkpointed.
// Order matters: Firestore pins the project location, Blaze must precede
// function deploys, App Engine anchors the scheduler.
import { createProject, addFirebase, createFirestore, linkBilling, enableApis, enableCoreApis, createAppEngine } from './steps/gcp-core.mjs';
import { writeSecrets } from './steps/secrets.mjs';
import { createHostingSite, createWebApp, configureAuth } from './steps/firebase-app.mjs';
import { createStorage } from './steps/storage.mjs';
import { scaffoldBrand, buildWeb, writeDeployConfig, deploySilo } from './steps/brand-build.mjs';
import { seedBrand, fixIam, capInstances, setArPolicy, verifyLive } from './steps/post-deploy.mjs';
import { createOwnerAccess } from './steps/owner-access.mjs';
import { exportSilo, suspendSilo, archiveSilo } from './steps/lifecycle.mjs';

export const STEPS = {
  createProject,
  addFirebase,
  enableCoreApis,    // free-tier APIs — createFirestore needs the API live
  createFirestore,   // early — pins europe-west3
  linkBilling,       // Blaze before Blaze-gated APIs
  enableApis,
  createAppEngine,   // scheduler anchor
  writeSecrets,
  createHostingSite,
  createWebApp,      // web config → brand firebase.ts
  configureAuth,
  createStorage,     // default bucket — the console "Get Started" click
  scaffoldBrand,
  buildWeb,
  writeDeployConfig,
  deploySilo,        // the long pole (~5-8 min)
  seedBrand,
  createOwnerAccess, // silo-side owner auth user + staff doc + setup link
  fixIam,            // every deploy strips allUsers invoker — repair
  capInstances,      // trial blast-radius cap
  setArPolicy,
  verifyLive,
};

// Teardown order — export is a hard gate before anything destructive.
export const LIFECYCLE_STEPS = {
  exportSilo,   // dump → control-plane archive bucket + manifest, verified
  suspendSilo,  // hosting off (idempotent — gone site = success)
  archiveSilo,  // delete project (fail-closed: requires verified export)
};
