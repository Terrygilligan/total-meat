import type { HttpsCallableResult } from 'firebase/functions';
import { getFunctionsInstance } from './firebase';
import type { SiteDraft, StartProvisioningInput } from './clientTypes';

const call =
  <Req, Res>(name: string) =>
  async (req: Req): Promise<HttpsCallableResult<Res>> => {
    const { httpsCallable } = await import('firebase/functions');
    return httpsCallable<Req, Res>(await getFunctionsInstance(), name)(req);
  };

export const api = {
  startProvisioning: call<StartProvisioningInput, { clientId: string; status: string }>(
    'startProvisioning',
  ),
  approveDesign: call<
    { clientId: string; decision: 'ship' | 'regenerate' | 'preset'; presetId?: string },
    { ok: boolean }
  >('approveDesign'),
  requestExport: call<{ clientId: string }, { ok: boolean; note: string }>('requestExport'),
  generateSiteDraft: call<{ prompt: string; attempt?: number }, { draft: SiteDraft }>(
    'generateSiteDraft',
  ),
};
