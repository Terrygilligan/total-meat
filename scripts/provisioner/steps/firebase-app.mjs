// Hosting site, web app + client config, auth config, authorized domains.
import { api, pollOperation, until } from '../lib/gcp.mjs';

export async function createHostingSite(ctx) {
  const { projectId, slug } = ctx;
  const siteId = ctx.siteId || slug;
  try {
    const s = await api(`https://firebasehosting.googleapis.com/v1beta1/projects/${projectId}/sites/${siteId}`);
    if (s.name) { ctx.siteId = siteId; ctx.log(`site ${siteId} exists`); return; }
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  const s = await api(`https://firebasehosting.googleapis.com/v1beta1/projects/${projectId}/sites?siteId=${siteId}`, {
    method: 'POST',
    body: {},
  });
  ctx.siteId = siteId;
  ctx.log(`hosting site ${siteId} created (${s.defaultUrl})`);
}

export async function createWebApp(ctx) {
  const { projectId, slug } = ctx;
  // reuse existing web app if present
  const apps = await api(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps`);
  let app = (apps.apps || []).find((a) => a.displayName === slug) || (apps.apps || [])[0];
  if (!app) {
    const op = await api(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps`, {
      method: 'POST',
      body: { displayName: slug },
    });
    const done = op.name ? await pollOperation(op.name, { label: 'createWebApp' }) : op;
    app = done.name ? done : (await api(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps`)).apps.find((a) => a.displayName === slug);
  }
  const cfg = await api(`https://firebase.googleapis.com/v1beta1/${app.name}/config`);
  ctx.webConfig = {
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId || projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
    measurementId: cfg.measurementId,
  };
  ctx.log(`web app config ready (${cfg.authDomain})`);
}

export async function configureAuth(ctx) {
  const { projectId, siteId } = ctx;
  const cfgUrl = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config`;
  // Identity Platform must be initialized before config exists
  // (initializeAuth = public variant, needs billing — already linked).
  let cur = {};
  try { cur = await api(cfgUrl); } catch {
    await api(`https://identitytoolkit.googleapis.com/v2/projects/${projectId}/identityPlatform:initializeAuth`, {
      method: 'POST',
      body: {},
    });
    await until(async () => !!(await api(cfgUrl).catch(() => null)), { label: 'identity platform init' });
    cur = await api(cfgUrl);
  }
  const domains = new Set(cur.authorizedDomains || []);
  [`${siteId}.web.app`, `${siteId}.firebaseapp.com`, `${projectId}.firebaseapp.com`].forEach((d) => domains.add(d));
  await api(cfgUrl + '?updateMask=signIn.email.enabled,signIn.email.passwordRequired,authorizedDomains', {
    method: 'PATCH',
    body: {
      signIn: { email: { enabled: true, passwordRequired: true } },
      authorizedDomains: [...domains],
    },
  });
  // Google provider: PATCH signIn.idp is not part of the admin config —
  // enable via console once, or accept email+password only for the trial.
  ctx.log('auth configured (email+password, authorizedDomains)');
}
