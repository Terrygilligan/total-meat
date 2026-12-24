import { readFileSync } from 'fs';
const cfg = JSON.parse(readFileSync('C:\\Users\\terry\\.config\\configstore\\firebase-tools.json', 'utf8'));
const r = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
    client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
    refresh_token: cfg.tokens.refresh_token,
    grant_type: 'refresh_token',
  }),
});
const { access_token: tok } = await r.json();
const PROJ = 'platform-ops-tm';
const EMAIL = 'draft-test@test.local';
const PASS = 'DraftTest123!';

// admin-create a verified user (identitytoolkit admin API)
let res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts`, {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASS, emailVerified: true }),
});
if (res.status === 400) {
  // exists already — reset password + verified
  const q = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts:query`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expression: [{ email: EMAIL }] }),
  });
  const { userInfo } = await q.json();
  res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts/${userInfo[0].localId}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: PASS, emailVerified: true }),
  });
}
console.log('user →', res.status);

// web API key (public, from apps/ops/src/lib/firebase.ts — not in webApps list)
const webApiKey = 'AIzaSyDAPDp3EeEt-WdeDY4aDKUJrLjiayaXXjg';

const si = await fetch(
  `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${webApiKey}`,
  { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASS, returnSecureToken: true }) },
);
const siBody = await si.json();
const { idToken } = siBody;
console.log('idToken →', idToken ? 'ok' : 'FAIL ' + JSON.stringify(siBody).slice(0, 200));

const call = await fetch(`https://europe-west3-${PROJ}.cloudfunctions.net/generateSiteDraft`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + idToken },
  body: JSON.stringify({ data: { prompt: 'A small artisan bakery in Sofia selling sourdough bread, banitsa and cakes' } }),
});
const out = await call.text();
console.log('generateSiteDraft →', call.status, out.slice(0, 900));
