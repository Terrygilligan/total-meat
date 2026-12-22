// Secret Manager: placeholder mail secrets + IAM for the runtime SAs.
// Mirrors what was done by hand for total-meat (DEPLOY.md): BREVO_API_KEY +
// RESEND_API_KEY exist so function deploys resolve params; real key is set
// later via firebase functions:secrets:set.
import { api, REGION } from '../lib/gcp.mjs';

const SECRETS = ['BREVO_API_KEY', 'RESEND_API_KEY'];

async function ensureSecret(projectId, name) {
  const base = `https://secretmanager.googleapis.com/v1/projects/${projectId}/secrets/${name}`;
  try {
    await api(base);
  } catch (e) {
    if (e.status !== 404) throw e;
    await api(`https://secretmanager.googleapis.com/v1/projects/${projectId}/secrets?secretId=${name}`, {
      method: 'POST',
      body: { replication: { automatic: {} } },
    });
  }
  // add a placeholder version if none exist
  const vers = await api(`${base}/versions`);
  if (!vers.versions || vers.versions.length === 0) {
    await api(`${base}:addVersion`, {
      method: 'POST',
      body: { payload: { data: Buffer.from('PLACEHOLDER-SET-REAL-KEY').toString('base64') } },
    });
  }
  return base;
}

export async function writeSecrets(ctx) {
  const { projectId, projectNumber } = ctx;
  if (!projectNumber) {
    ctx.projectNumber = (await api(`https://cloudresourcemanager.googleapis.com/v3/projects/${projectId}`)).name.split('/')[1];
  }
  for (const name of SECRETS) {
    const base = await ensureSecret(projectId, name);
    // grant secretAccessor to compute SA (gen2 runtime) + appspot SA (gen1 legacy)
    const pol = await api(`${base}:getIamPolicy`, { method: 'POST', body: {} }).catch(() => ({ bindings: [] }));
    const members = [
      `serviceAccount:${ctx.projectNumber}-compute@developer.gserviceaccount.com`,
      `serviceAccount:${projectId}@appspot.gserviceaccount.com`,
    ];
    const existing = (pol.bindings || []).flatMap((b) => (b.role === 'roles/secretmanager.secretAccessor' ? b.members : []));
    const missing = members.filter((m) => !existing.includes(m));
    if (missing.length) {
      const bindings = [
        ...(pol.bindings || []).filter((b) => b.role !== 'roles/secretmanager.secretAccessor'),
        { role: 'roles/secretmanager.secretAccessor', members: [...existing, ...missing] },
      ];
      await api(`${base}:setIamPolicy`, { method: 'POST', body: { policy: { bindings } } });
    }
    ctx.log(`secret ${name} ready`);
  }
}
