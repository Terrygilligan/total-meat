// ops emulator walkthrough — exercises the apps/ops flow against the
// emulator suite (auth 9100 / firestore 8180 / functions 5101):
//   create account → set emailVerified (emulator REST) → startProvisioning
//   (real CF siteverify w/ test secret) → clients doc → advance status →
//   requestExport → generateSiteDraft (REAL Vertex call via ADC).
// Run: emulators:start in ops/ first, then:
//   node scripts/ops-e2e-test.mjs
const AUTH = 'http://localhost:9100';
const FS = 'http://localhost:8180';
const FN = 'http://localhost:5101/platform-ops-tm/europe-west3';
const PID = 'platform-ops-tm';
const KEY = 'fake-api-key'; // any string works on the auth emulator
const email = `e2e-${Date.now()}@test.local`;
const pass = 'password1';

const j = (r) => r.json();
const api = async (url, body, headers = {}) => {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const d = await j(r);
  if (!r.ok) throw new Error(`${url} -> ${r.status}: ${JSON.stringify(d).slice(0, 300)}`);
  return d;
};

let pass_n = 0, fail_n = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass_n++ : fail_n++;
};

// 1. signup
const up = await api(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, {
  email, password: pass, returnSecureToken: true,
});
check('auth signUp', !!up.idToken, up.localId);
const uid = up.localId;

// 2. verify email the way a user does: sendOobCode → emulator oobCodes →
// confirmEmailVerification → fresh token carries email_verified.
await api(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${KEY}`, {
  requestType: 'VERIFY_EMAIL', idToken: up.idToken,
});
const oobs = await fetch(`${AUTH}/emulator/v1/projects/${PID}/oobCodes`).then(j);
const code = (oobs.oobCodes || []).find((c) => c.email === email && c.requestType === 'VERIFY_EMAIL');
check('verification email issued', !!code);
await api(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:update?key=${KEY}`, {
  oobCode: code.oobCode,
});
const signin = await api(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, {
  email, password: pass, returnSecureToken: true,
});
const idToken = signin.idToken;
const claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64').toString());
check('email_verified claim', claims.email_verified === true);

const authz = { Authorization: `Bearer ${idToken}` };
const callFn = (name, data) =>
  api(`${FN}/${name}`, { data }, authz).then((d) => d.result ?? d);

// 3. startProvisioning (Turnstile: real siteverify, CF test secret accepts any token)
let clientId;
try {
  const r = await callFn('startProvisioning', {
    displayName: 'E2E Bakery',
    slug: 'e2e-bakery',
    presetId: 'bakery',
    brandJson: { features: { ordering: true, variableWeight: false } },
    settings: { orderingEnabled: true, variableWeight: false },
    turnstileToken: 'test-token',
    design: { kind: 'preset' },
  });
  clientId = r.clientId;
  check('startProvisioning', clientId === 'e2e-bakery', `status=${r.status}`);
} catch (e) {
  check('startProvisioning', false, e.message);
}

// 4. clients doc exists + owner-readable
const docUrl = `${FS}/v1/projects/${PID}/databases/(default)/documents/clients/${clientId}`;
const doc = await fetch(docUrl, { headers: authz });
check('clients doc owner-read', doc.status === 200);
const docJson = await doc.json();
check('status=provisioning', docJson.fields?.status?.stringValue === 'provisioning');
check('ownerUid matches', docJson.fields?.ownerUid?.stringValue === uid);

// 5. rules deny writes + non-owner reads
const write = await fetch(docUrl + '?updateMask.fieldPaths=status', {
  method: 'PATCH',
  headers: { ...authz, 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { status: { stringValue: 'trial' } } }),
});
check('client write denied', write.status === 403);

// 6. advance the doc to trial (owner-bypass token = runner's write path)
const advance = await fetch(
  `${FS}/v1/projects/${PID}/databases/(default)/documents/clients/${clientId}?updateMask.fieldPaths=status&updateMask.fieldPaths=siteUrl&updateMask.fieldPaths=provisioningStep&updateMask.fieldPaths=trialEndsAt`,
  {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        status: { stringValue: 'trial' },
        provisioningStep: { stringValue: 'done' },
        siteUrl: { stringValue: 'https://e2e-bakery.web.app' },
        trialEndsAt: { timestampValue: new Date(Date.now() + 14 * 86400000).toISOString() },
      },
    }),
  },
);
check('runner-advance to trial', advance.status === 200);

// 7. owner list query (dashboard path)
const listQ = await api(
  `${FS}/v1/projects/${PID}/databases/(default)/documents:runQuery`,
  { structuredQuery: { from: [{ collectionId: 'clients' }], where: { fieldFilter: { field: { fieldPath: 'ownerUid' }, op: 'EQUAL', value: { stringValue: uid } } } } },
  authz,
).catch((e) => e);
check('ownerUid list query', Array.isArray(listQ) && listQ.length > 0);

// 8. requestExport
try {
  const r = await callFn('requestExport', { clientId });
  check('requestExport', r.ok === true, r.note);
} catch (e) {
  check('requestExport', false, e.message);
}

// 9. generateSiteDraft — REAL Vertex call through ADC (proves SA + model path)
try {
  const r = await callFn('generateSiteDraft', {
    prompt: 'A family honey farm near Pleven selling jarred honey, propolis and beeswax candles',
  });
  const d = r.draft;
  check(
    'generateSiteDraft',
    !!d && d.products?.length >= 2 && /^#[0-9a-f]{6}$/i.test(d.themeVars?.['--ink'] || ''),
    d ? `${d.displayName} / ${d.suggestedPresetId} / ${d.products.length} products` : 'no draft',
  );
  if (d) console.log('   palette:', JSON.stringify(d.themeVars));
} catch (e) {
  check('generateSiteDraft', false, e.message);
}

console.log(`\n${pass_n} passed, ${fail_n} failed`);
process.exit(fail_n ? 1 : 0);
