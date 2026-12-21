# Gotchas — symptom → cause → workaround

Two sections: **Environment faults** (this machine/shell) and
**Architectural traps** (Firebase/platform behavior). AGENTS.md §5 carries the
condensed list; this file holds the detail. Add new entries the moment a fault
costs you time — same change as the fix.

## Environment faults

### Emulators hang forever at "Initializing emulators" / before functions register

- **Cause:** firebase-tools prompts on stdin for *every* unresolved param —
  `defineString` params prompt even when they have defaults, and secrets
  declared via `defineSecret` prompt for values. `resolveBackend` runs
  `nonInteractive: false`, so a background/no-TTY shell blocks silently.
- **Fix:** `functions/.env.local` supplies `defineString` values
  (`MAIL_PROVIDER=brevo`, `MAIL_FROM=…`) and `functions/.secret.local`
  supplies secret values (dummy strings are fine for the emulator). Both are
  gitignored. Emulator dotenv order: `.env` → `.env.<projectId>` → `.env.local`.

### Emulators: "Unable to detect a Java Runtime" / firestore.jar fails

- **Cause:** system PATH JDK is 17; Firestore emulator needs JDK 21+.
- **Fix:** portable Temurin 21 lives at `C:\tools\jdk-21.0.13.1+2` (also
  `jdk21.zip` there). `JAVA_HOME` alone is NOT consulted — prepend
  `C:\tools\jdk-21.0.13.1+2\bin` to PATH and export `WSLENV=PATH/p` so Windows
  processes see it. JDK at `~/.jdks` is 19 — too old.

### Newly added trigger function never fires in the emulator

- **Cause:** the functions emulator does not hot-add new triggers; it loads
  trigger definitions once at startup.
- **Fix:** full `emulators:start` restart — which **wipes all emulator data**;
  re-run `scripts/seed.mjs` + `scripts/make-test-accounts.mjs` afterwards.

### npm/firebase/shim commands fail or hang under the agent shell

- **Cause:** agent shell is WSL bash; `npm.cmd`, `firebase.cmd`, `gcloud.cmd`
  are Windows binaries — some work via `shell: true`, `.cmd` shims don't run
  directly, and WSL env vars don't cross unless listed in `WSLENV` (empty
  values are dropped).
- **Fix:** invoke JS entries via `"C:\Program Files\nodejs\node.exe"`:
  npm → `C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js`,
  firebase → `C:\Users\terry\AppData\Roaming\npm\node_modules\firebase-tools\lib\bin\firebase.js`.

### Bash silently mangles commands containing `$VAR`

- **Cause:** this shell expands/strips `$` references unpredictably.
- **Fix:** literal paths only in commands, or put logic in a `.mjs` script
  file and invoke it.

### Emulators unreachable from WSL scripts

- **Cause:** emulators bind to Windows localhost; WSL `localhost` ≠ Windows
  `localhost` on some setups.
- **Fix:** run `scripts/*.mjs` via Windows `node.exe` (scripts default
  `FIRESTORE_EMULATOR_HOST=localhost:8080` internally). If needed, use the
  host IP from `ip route show default`.

### Edits to rule/config files "succeed" but never hit disk

- **Cause:** IDE always-on-rules overlay intercepts writes.
- **Fix:** verify with `git status`/`git diff` (or `wc -l`/`head`) after every
  edit before claiming it landed.

## Architectural traps

### All functions deploy but every one fails to start (15 KB upload)

- **Cause:** `firebase.json` functions `ignore` contained `"lib"` — the
  compiled output was excluded from the upload package.
- **Rule:** never add `lib`/`dist`/`node_modules` exclusions to functions
  `ignore` — deploys ship the prebuilt output; `functions/package.json` deps
  must be self-contained (npm workspaces deps are resolved at build time).

### Deploy fails resolving secrets that "have defaults"

- **Cause:** deploy-time param resolution hits the REAL project — secrets
  must exist in Secret Manager, params via `functions/.env`.
- **Fix:** create placeholder secrets first (Secret Manager API or console),
  keep `functions/.env` with `MAIL_PROVIDER`/`MAIL_FROM`. Replace placeholders
  with the real Brevo key via `firebase functions:secrets:set`.

### Scheduled function fails to deploy: "Cloud Scheduler… App Engine"

- **Cause:** Cloud Scheduler requires an App Engine app in the project to
  anchor the region.
- **Fix:** create it once (`apps/total-meat` in `europe-west3`) — already
  done; an empty AE app costs nothing, but never deploy AE *services*.

### `functions:delete <many>` fails on "adminSdkConfig" endpoint

- **Cause:** flaky batch endpoint in firebase-tools.
- **Fix:** delete functions one-by-one — `scripts/delete-legacy-functions.mjs`
  shows the pattern (also removes AR artifacts + Scheduler jobs per function).

### Transient "Cloud Runtime Config" error mid-deploy

- **Fix:** deploy `--except functions` first, then retry functions.

### Ordering/querying: test order rejected below zone minimum

- **Cause:** `deliveryZones` docs carry `minOrder` € values.
- **Rule:** size test orders dynamically from product price (see
  `scripts/e2e-test.mjs` — picks priciest product, qty to clear the minimum).

### Slot queries return nothing

- **Cause:** slot docs store `zoneIds` (array), not `zoneId`.
- **Rule:** query `where('zoneIds', 'array-contains', zoneId)`.

### Cloned brand renders raw i18n keys / crashes on theme

- **Cause:** `brands/_template` was missing locale JSONs + `theme.css`;
  `main.tsx` imports `@brand/theme.css` unconditionally and locales load via
  `import.meta.glob` over `brands/*/i18n/*.json`.
- **Rule:** `_template` must stay a complete, buildable brand — adding a
  feature that requires a brand file means adding it to `_template` too.

### "firestore.rules change broke the live site"

- **Cause:** `total-meat` is LIVE — rules deploys take effect immediately.
- **Rule:** always test rule changes against emulators first; same discipline
  as `farmfresh-5e95e` where two apps share one ruleset.

### Stale staff permission leaks after sign-out (Admin tab visible logged-out)

- **Cause:** fixed 2026-11 — async `getDoc(staff/{uid})` could resolve after
  auth change and grant staff state to the wrong/no user.
- **Rule:** any async post-auth fetch must re-check `auth.currentUser?.uid`
  before applying result.

### Every callable returns 403 from Google Frontend (before reaching the function)

- **Symptom:** browser shows `internal [0]`; console CORS error, OPTIONS
  preflight 403. `curl -X OPTIONS <fn url>` → bare `403 Forbidden` HTML.
- **Cause:** the Cloud Run services backing gen2 functions had an **empty
  invoker IAM policy** — nothing could invoke them. Callable functions must be
  publicly invocable (auth is enforced inside via `request.auth`).
- **Fix:** add `roles/run.invoker` for `allUsers` on each service via
  `run.googleapis.com` `:getIamPolicy`/`:setIamPolicy` (firebase CLI OAuth token
  works when gcloud creds are expired — see Prod access). Verify:
  `curl -X OPTIONS https://europe-west3-total-meat.cloudfunctions.net/<fn>`
  must return `204` + `access-control-allow-origin`.

### Google sign-in popup 404s through the SPA (React Router "Unexpected Application Error")

- **Cause:** the PWA service worker answered *every* navigation with
  `index.html` — including Firebase's reserved `/__/auth/handler` on
  `<project>.firebaseapp.com` (a SW registers there after any visit).
- **Fix:** `workbox.navigateFallbackDenylist: [/^\/__\//]` in vite.config.
  The old SW stays active until a page on that origin reloads — first popup
  may still fail once, then self-heals (or unregister via DevTools).

### `auth/unauthorized-domain` on a second hosting site

- **Cause:** `signInWithPopup` only permits origins in Identity Toolkit
  `authorizedDomains` — new sites aren't added automatically.
- **Fix:** PATCH `identitytoolkit.googleapis.com/v2/projects/<p>/config`
  (`updateMask=authorizedDomains`) with the full list incl.
  `<site>.web.app` + `<site>.firebaseapp.com`.

### Auth popup/fonts blocked by hosting CSP

- **Cause:** `script-src 'self'` blocked `apis.google.com/js/api.js` (the
  gapi client Firebase Auth loads for popups); `style-src`/`font-src`
  blocked Google Fonts (`fonts.googleapis.com` css + `fonts.gstatic.com`
  files) used by brand themes.
- **Rule:** hosting CSP needs `script-src … https://apis.google.com`,
  `style-src … https://fonts.googleapis.com`, `font-src … https://fonts.gstatic.com`.

### `INTERNAL [500]` from a callable on an edge-case payload

- **Cause:** `schema.parse(request.data)` throws ZodError → unhandled → 500.
  (Google sign-in sent `phone:''` which failed `min(6)`.)
- **Rule:** use `safeParse` and re-throw `HttpsError('invalid-argument', msg)`;
  treat `''` as a valid "unset" for optional profile fields.

### `Missing or insufficient permissions` right after sign-in

- **Cause:** a `getDoc` fired in the same tick as `onAuthStateChanged` can
  reach Firestore before its auth token propagates → rules see anonymous →
  denied → unhandled promise rejection (and e.g. a missed staff check).
- **Rule:** wrap immediate post-login reads in catch + retry once (~800ms);
  never leave `.then()` on Firestore reads without `.catch()`.

### Store-scoped staff: every orders list query is denied outright

- **Cause:** rules scope order reads by `resource.data.storeId in
  staffStoreIds()` — a query without a `storeId` filter can return docs the
  rule rejects, so Firestore refuses the WHOLE query (not per-doc filtering).
- **Rule:** any client `orders` query under staff context must add
  `where('storeId','in',staff.storeIds)` (or `==` for one store) when
  `staff.storeIds` is non-empty. Two `in` filters can't combine — WeighIn
  runs one query per store and merges client-side; Dashboard/manifest query
  by `storeId` and filter date/slot client-side. Same constraint applies to
  callables: `requireOrderStoreAccess` blocks mutations on other stores'
  orders.

### `vite build --outDir` misses brand assets (and clobbers another brand's dist)

- **Cause:** the `brand-assets` plugin's `closeBundle` hardcoded
  `dist/brand|robots|sitemap` — ignored `--outDir` AND overwrote the default
  bundle's assets with the other brand's.
- **Fix:** capture `config.build.outDir` in `configResolved` and write there.
  Per-brand bundles go to `dist-<brandId>` via `scripts/build-brand.mjs`.

## Prod access without console

- firebase-tools' stored OAuth token (`~/.config/configstore/firebase-tools.json`,
  refresh → access token) authorizes REST calls to firebase.googleapis.com,
  firestore.googleapis.com, secretmanager.googleapis.com,
  serviceusage.googleapis.com, appengine.googleapis.com,
  identitytoolkit.googleapis.com, run.googleapis.com — the whole project
  was provisioned this way. `scripts/seed.mjs` accepts it via
  `FIREBASE_CLI_TOKEN` + `--prod` + `CONFIRM=yes`.
- **firebase-admin's Firestore client rejects the raw OAuth-token credential**
  (`getAccessToken` objects) — token exchange alone can't drive `seed*` /
  `backup` scripts against prod. They fall back to
  `applicationDefault()` when `--prod`/`GOOGLE_APPLICATION_CREDENTIALS` is set;
  gcloud's `application_default_credentials.json` exists on this machine and
  keeps working even when `gcloud`'s *account* credentials are expired
  (gcloud CLI commands fail, ADC/SDK calls succeed).

### Headless Chrome clamps window width to ~489px — cannot test 320px reflow

- **Symptom:** `--window-size=320,800` screenshots show content clipped at
  320px, looking like horizontal overflow — but `documentElement.clientWidth`
  is actually ~489. The screenshot is a 489-wide layout cropped to 320.
- **Workaround:** serve a same-origin wrapper page that iframes the app at
  `width:320px` and reports `scrollWidth` + offenders into `document.title`,
  then read it via `--dump-dom`. (Used for the WCAG 1.4.10 check 2026-12-21.)
