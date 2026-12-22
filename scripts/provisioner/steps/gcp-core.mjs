// Core GCP/Firebase resource steps — the manual DEPLOY.md path, automated.
// Every step is idempotent: check-before-create + poll-until-ready.
import { api, pollOperation, until, REGION, BILLING_ACCOUNT } from '../lib/gcp.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function createProject(ctx) {
  const { projectId } = ctx;
  try {
    await api(`https://cloudresourcemanager.googleapis.com/v3/projects/${projectId}`);
    ctx.log(`project ${projectId} exists`);
    return;
  } catch (e) {
    if (e.status !== 403 && e.status !== 404) throw e;
  }
  const op = await api('https://cloudresourcemanager.googleapis.com/v3/projects', {
    method: 'POST',
    body: { projectId, displayName: ctx.displayName || projectId },
  });
  await pollOperation('https://cloudresourcemanager.googleapis.com/v3/' + op.name, { label: 'createProject' });
  await until(async () => {
    const p = await api(`https://cloudresourcemanager.googleapis.com/v3/projects/${projectId}`);
    return p.state === 'ACTIVE';
  }, { label: 'project ACTIVE' });
  ctx.projectNumber = (await api(`https://cloudresourcemanager.googleapis.com/v3/projects/${projectId}`)).name.split('/')[1];
  ctx.log(`project ${projectId} active (#${ctx.projectNumber})`);
}

export async function addFirebase(ctx) {
  const { projectId } = ctx;
  try {
    const p = await api(`https://firebase.googleapis.com/v1beta1/projects/${projectId}`);
    if (p.state === 'ACTIVE') { ctx.log('firebase already added'); return; }
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  const op = await api(`https://firebase.googleapis.com/v1beta1/projects/${projectId}:addFirebase`, {
    method: 'POST',
    body: {},
  });
  await pollOperation(op.name, { label: 'addFirebase' });
  ctx.log('firebase added');
}

export async function createFirestore(ctx) {
  const { projectId } = ctx;
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)`;
  try {
    const db = await api(url);
    if (db.name) { ctx.log('firestore (default) exists'); return; }
  } catch (e) {
    if (e.status !== 404 && e.status !== 403) throw e;
  }
  // API-enablement propagation races are normal — retry the create on 403/404.
  let op;
  await until(async () => {
    try {
      op = await api(`https://firestore.googleapis.com/v1/projects/${projectId}/databases?databaseId=(default)`, {
        method: 'POST',
        body: { locationId: REGION, type: 'FIRESTORE_NATIVE' },
      });
      return true;
    } catch (e) {
      if (e.status === 403 || e.status === 404) return false;
      throw e;
    }
  }, { tries: 40, intervalMs: 10000, label: 'firestore API propagation' });
  if (op.name) await pollOperation(`https://firestore.googleapis.com/v1/${op.name}`, { label: 'createFirestore', tries: 90 });
  // Firestore needs a moment before writes work reliably
  await sleep(5000);
  ctx.log('firestore created in ' + REGION);
}

export async function linkBilling(ctx) {
  const { projectId } = ctx;
  const url = `https://cloudbilling.googleapis.com/v1/projects/${projectId}/billingInfo`;
  try {
    const bi = await api(url);
    if (bi.billingAccountName === BILLING_ACCOUNT && bi.billingEnabled) {
      ctx.log('billing already linked');
      return;
    }
  } catch { /* falls through to link */ }
  await api(url, { method: 'PUT', body: { billingAccountName: BILLING_ACCOUNT } });
  ctx.log('billing linked to ' + BILLING_ACCOUNT);
}

// Free-tier APIs safe to enable before Blaze billing is linked.
const CORE_APIS = ['firestore.googleapis.com', 'firebasehosting.googleapis.com', 'identitytoolkit.googleapis.com'];

export async function enableCoreApis(ctx) {
  const { projectId } = ctx;
  const op = await api(`https://serviceusage.googleapis.com/v1/projects/${projectId}/services:batchEnable`, {
    method: 'POST',
    body: { serviceIds: CORE_APIS },
  });
  if (op.name) await pollOperation(`https://serviceusage.googleapis.com/v1/${op.name}`, { label: 'enableCoreApis', tries: 90 });
  await until(async () => {
    const s = await api(`https://serviceusage.googleapis.com/v1/projects/${projectId}/services/firestore.googleapis.com`);
    return s.state === 'ENABLED';
  }, { label: 'firestore API enabled' });
  ctx.log(`${CORE_APIS.length} core APIs enabled`);
}

const APIS = [
  'firestore.googleapis.com',
  'firebasehosting.googleapis.com',
  'identitytoolkit.googleapis.com',
  'secretmanager.googleapis.com',
  'run.googleapis.com',
  'cloudfunctions.googleapis.com',
  'cloudbuild.googleapis.com',
  'artifactregistry.googleapis.com',
  'eventarc.googleapis.com',
  'pubsub.googleapis.com',
  'cloudscheduler.googleapis.com',
  'appengine.googleapis.com',
  'firebaserules.googleapis.com',
  'storage.googleapis.com',
  'firebasestorage.googleapis.com',
];

export async function enableApis(ctx) {
  const { projectId } = ctx;
  const op = await api(`https://serviceusage.googleapis.com/v1/projects/${projectId}/services:batchEnable`, {
    method: 'POST',
    body: { serviceIds: APIS },
  });
  if (op.name) await pollOperation(`https://serviceusage.googleapis.com/v1/${op.name}`, { label: 'enableApis', tries: 90 });
  // propagation
  await until(async () => {
    const s = await api(`https://serviceusage.googleapis.com/v1/projects/${projectId}/services/firestore.googleapis.com`);
    return s.state === 'ENABLED';
  }, { label: 'firestore API enabled' });
  ctx.log(`${APIS.length} APIs enabled`);
}

export async function createAppEngine(ctx) {
  const { projectId } = ctx;
  try {
    const app = await api(`https://appengine.googleapis.com/v1/apps/${projectId}`);
    if (app.id) { ctx.log('app engine exists'); return; }
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  const op = await api('https://appengine.googleapis.com/v1/apps', {
    method: 'POST',
    body: { id: projectId, locationId: REGION },
  });
  if (op.name) await pollOperation(`https://appengine.googleapis.com/v1/${op.name}`, { label: 'createAppEngine', tries: 90 });
  ctx.log('app engine created in ' + REGION);
}
