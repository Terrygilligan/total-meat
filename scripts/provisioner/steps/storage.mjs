// Firebase Storage default bucket — the console "Get Started" click, via API.
import { api, pollOperation, until, REGION } from '../lib/gcp.mjs';

export async function createStorage(ctx) {
  const { projectId } = ctx;
  const base = `https://firebasestorage.googleapis.com/v1beta/projects/${projectId}`;
  try {
    const b = await api(`${base}/defaultBucket`);
    if (b.name) { ctx.log(`storage bucket exists (${b.name})`); return; }
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  let op;
  await until(async () => {
    try {
      op = await api(`${base}/defaultBucket`, {
        method: 'POST',
        body: { location: REGION },
      });
      return true;
    } catch (e) {
      if (e.status === 403 || e.status === 404 || e.status === 409) return false;
      throw e;
    }
  }, { tries: 40, intervalMs: 10000, label: 'storage API propagation' });
  if (op?.name && op.name.includes('operations/')) {
    await pollOperation(op.name.startsWith('http') ? op.name : `https://firebasestorage.googleapis.com/v1beta/${op.name}`, { label: 'createStorage' });
  }
  await until(async () => {
    const b = await api(`${base}/defaultBucket`).catch(() => null);
    return !!b?.name;
  }, { label: 'default bucket visible' });
  ctx.log('storage default bucket created');
}
