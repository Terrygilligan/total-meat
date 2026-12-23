// GCP REST helpers for cross-project control-plane ops (suspend hosting,
// delete project). Auth: the ops project's default service account via
// firebase-admin applicationDefault — same credential family the provisioner
// scripts use locally.
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
if (!getApps().length)
    initializeApp();
let cached = null;
export async function accessToken() {
    if (cached && cached.exp > Date.now() + 60_000)
        return cached.token;
    const cred = applicationDefault();
    const t = await cred.getAccessToken();
    cached = { token: t.access_token, exp: Date.now() + (t.expires_in ?? 3500) * 1000 };
    return cached.token;
}
export async function api(url, { method = 'GET', body } = {}) {
    const res = await fetch(url, {
        method,
        headers: {
            Authorization: `Bearer ${await accessToken()}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
        const text = await res.text();
        const err = new Error(`${method} ${url} -> ${res.status}: ${text.slice(0, 300)}`);
        err.status = res.status;
        throw err;
    }
    const text = await res.text();
    return text ? JSON.parse(text) : {};
}
export async function deleteHostingSite(projectId, siteId) {
    await api(`https://firebasehosting.googleapis.com/v1beta1/projects/${projectId}/sites/${siteId}`, { method: 'DELETE' });
}
export async function deleteProject(projectId) {
    await api(`https://cloudresourcemanager.googleapis.com/v1/projects/${projectId}`, {
        method: 'DELETE',
    });
}
//# sourceMappingURL=gcp.js.map