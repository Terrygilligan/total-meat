// One-shot verification: registry state + real GCP state after --teardown.
import { opsDb } from './provisioner/machine.mjs';
import { api } from './provisioner/lib/gcp.mjs';

const id = process.argv[2] || 'tm-lifecycle-proof';
const projectId = process.argv[3] || 'tm-lifecycle-proof-tm';
const siteId = process.argv[4] || 'tm-lifecycle-proof';

const doc = await opsDb('platform-ops-tm').collection('clients').doc(id).get();
const d = doc.data();
console.log('REGISTRY status:', d.status, '| lifecycleStep:', d.lifecycleStep, '| provisioningStep:', d.provisioningStep);
console.log('REGISTRY markers — suspendedAt:', !!d.ctx?.lifecycle?.suspendedAt, '| exportPath:', d.ctx?.lifecycle?.exportPath || 'none');

const proj = await api('https://cloudresourcemanager.googleapis.com/v1/projects/' + projectId)
  .catch((e) => ({ err: e.status }));
console.log('GCP project state:', proj.lifecycleState || proj.err);

const site = await api('https://firebasehosting.googleapis.com/v1beta1/projects/' + projectId + '/sites/' + siteId)
  .then(() => 'STILL EXISTS')
  .catch((e) => (e.status === 404 ? 'gone (404)' : 'err ' + e.status));
console.log('Hosting site:', site);

const expPath = d.ctx?.lifecycle?.exportPath;
const exp = expPath
  ? await api('https://storage.googleapis.com/storage/v1/b/platform-ops-tm-exports/o/' + encodeURIComponent(expPath))
      .then((o) => 'present (' + o.size + 'B)')
      .catch((e) => 'MISSING ' + e.status)
  : 'no exportPath in ctx';
console.log('Export object:', exp);
process.exit(0);
