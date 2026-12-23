# Total Meat platform — agent guide

Permanent instruction file for all AI assistants (Devin, Jules, Cascade, Cursor, Copilot, …)
working in this repository. **Read this file, `docs/handover/INDEX.md` (the handover hub),
`docs/MODEL.md` (data model), `docs/DECISIONS.md` (locked decisions), and `docs/DEPLOY.md`
(provisioning/deploy runbook) before writing any code.** Those docs hold locked decisions — a
stale doc is how parallel agents produce incompatible work that gets discarded. If this file
conflicts with them, they win — and the conflict means a doc needs updating in the same change.

## 1. Mission & invariants

White-label meat ordering & delivery platform. Brand-agnostic core + `brands/<brand>` config;
first brand = `total-meat` (Pavlikeni, Bulgaria). Live at **https://total-meat.web.app**,
Firebase project `total-meat`, all resources `europe-west3`.
Repo: `origin = github.com/Terrygilligan/total-meat` (branch `main`, initialized 2026-11-27).

These are invariants, not conventions — violating one is a defect even if tests pass:

- **One Firebase project per brand**, all resources `europe-west3`. This repo deploys ONLY to
  `total-meat` — never run deploy/rules commands against `farmfresh-5e95e` (it hosts unrelated
  live sites: Utility Hub, Games Hub; a rules deploy there would clobber them).
- **All client writes go through callable functions** (server-side price/weight/promo/slot
  logic). Client Firestore reads are fine; rules deny all client writes.
- **COD only.** Final totals come from admin weigh-in, never the client. Guests may order COD
  but must pass phone OTP (`guestCheckout` + `phoneVerification` brand flags). Registered users
  must verify email before ordering (client gate + `placeOrder` server check).
- **Brands never import from `apps/` or `packages/`** — they are config folders
  (`brand.json`, `brand.config.ts`, `theme.css`, `i18n/`, `assets/`, `firebase.ts`). New brands
  are cloned from `brands/_template`, which must stay complete — a missing file breaks the
  build (e.g. `main.tsx` imports `@brand/theme.css` unconditionally).
- **EUR primary currency**; `showBgnDual` toggles BGN display.
- **No secrets in the repo.** `functions/.env.local`, `functions/.secret.local`,
  `functions/.env` are gitignored and must stay that way. `brands/<brand>/firebase.ts` holds
  the web SDK config — public by design, NOT a secret. Never commit
  `*-firebase-adminsdk-*.json`.
- **Mail never blocks orders.** `sendMail` (`mail/{id}` onCreate → Brevo REST) records
  `delivery.state` on the doc and no-ops safely without a key; a mail failure must never fail
  the order flow.
- **Erasure never deletes order docs.** `deleteAccount` decouples identity from
  the order record: `delivered` orders keep their billing snapshot (statutory
  tax retention) with `customer.uid` → `null`; cancelled/failed orders are
  anonymized. Never add a cascade delete from users to orders.
- **Cost axiom: everything scales to zero.** No resource gets provisioned that bills while
  idle — no min-instances, no cpu-always-allocated, no VPC connectors/Redis/Cloud SQL/GCE.
  The only scheduled job is `firebase-schedule-dailySlotRollover-europe-west3` and the only
  App Engine presence is the empty anchor app Scheduler requires. Verify with
  `npm run cost-check` (daily habit; exit 1 = something is billing).

## 2. Commands (WSL shell — invoke Windows node)

```bash
NODE="/mnt/c/Program Files/nodejs/node.exe"
NPM="C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js"
FIREBASE="C:\\Users\\terry\\AppData\\Roaming\\npm\\node_modules\\firebase-tools\\lib\\bin\\firebase.js"

"$NODE" "$NPM" install              # workspaces install (use --legacy-peer-deps if needed)
"$NODE" "$NPM" run dev              # vite dev (BRAND=total-meat default; BRAND=x to switch)
"$NODE" "$NPM" run build            # typecheck + build web + functions  — the build gate
"$NODE" "$FIREBASE" emulators:start # local firebase (auth/firestore/functions/hosting/storage)
"$NODE" "$FIREBASE" deploy --project total-meat
"$NODE" scripts/seed.mjs            # seed emulators; --prod + CONFIRM=yes + FIREBASE_CLI_TOKEN for prod
"$NODE" scripts/seed-brand.mjs <brand>   # seed a brand's catalog (clears the collections it owns first)
"$NODE" scripts/make-test-accounts.mjs   # recreate emulator test accounts
"$NODE" scripts/e2e-test.mjs             # full E2E suite against emulators (21 checks)
"$NODE" scripts/cost-check.mjs      # daily leak check (needs gcloud auth); exit 1 = something bills
"$NODE" scripts/cost-check.mjs <projectIds...>  # args override; default = all brands' firebaseProjectId
"$NODE" scripts/check-run-iam.mjs     # audit all Cloud Run invoker IAM (--fix repairs allUsers)
"$NODE" scripts/backup-firestore.mjs --prod    # on-demand JSON dump → backups/ (gitignored)
```

`VITE_USE_EMULATORS=true` env makes the web app talk to local emulators.

Test accounts (emulator only): `owner@test.local`/`password1` (staff, owner perms) +
`customer@test.local`/`password1` (has orders #1007/#1008, addresses, loyalty pts).
`terrythemeat@duck.com` exists in **prod** auth (from the email-verification smoke test).

## 3. Definition of done

1. `npm run build` clean (typecheck + web + functions).
2. `scripts/e2e-test.mjs` passes against the emulator suite when the change touches ordering,
   auth, slots, or rules.
3. Every invariant in §1 that the change touches is preserved.
4. Docs updated **in the same change**: `MODEL.md` for schema/field changes, `DECISIONS.md`
   for choice changes, `DEPLOY.md` for deploy/provisioning steps, this file for workflow or
   environment gotchas. If a new developer would fail without knowing it, it goes in a doc now.

## 4. Agent behavior rules

- **Push back.** The operator works solo — the agent IS the review. When an approach is wrong,
  say so with reasoning; name tradeoffs unprompted; propose the better path before
  implementing the asked one.
- **Ask before inventing** data-model fields, role names, status enums, or collection names
  not already in `MODEL.md` or the code.
- **Prefer diffs over rewrites.** Match surrounding conventions; no drive-by refactors.
- **Ask before adding/upgrading dependencies.** Explain why; no drive-by version bumps.
- **Modularize by default** — self-contained, portable modules (owner's goal: "write once,
  deploy many times" across future brands).
- **Git: no stored identity, `gh` is the credential source** — commit locally with per-command
  `-c user.name=Terrygilligan -c user.email=Terrygilligan@users.noreply.github.com` (never write
  git config). For pushes, `gh` is authed (keyring, `repo` scope): use a per-command credential
  helper `'!f() { echo username=x-access-token; echo "password=$(gh auth token)"; }; f'` —
  keeps the token out of config/remotes. If that fails, hand the push to the operator.
- **Verify file writes landed** (`git status`/`git diff`) — on this machine, edits to
  rule/config files can report success but never reach NTFS via the IDE overlay.

## 5. Environment gotchas (hard-won — read before emulators/deploy)

Condensed list — full symptom→cause→workaround detail lives in
`docs/handover/continuity/gotchas.md`. New faults go there in the same change.

**WSL/Windows boundary**

- npm + firebase CLIs are Windows binaries: call their JS entry via Windows `node.exe`
  (paths above); `npm.cmd`/`firebase.cmd` fail under bash. WSL env vars reach Windows
  processes only via `WSLENV` (and empty values are dropped). The bash shell **strips
  `$VAR` references** — use literal paths in commands or write a `.mjs` script file.
- Emulators bind to **Windows** localhost — run `scripts/*.mjs` via `"$NODE"`, not WSL node.

**Emulator startup (the hang)**

- Needs **JDK 21+** (system PATH has 17): prepend `C:\tools\jdk-21.0.13.1+2\bin` to PATH via
  `WSLENV=PATH/p`. `JAVA_HOME` alone is not consulted by firebase-tools.
- Functions declaring params/secrets **block forever on an interactive stdin prompt** in a
  non-TTY shell — every unresolved `defineString` prompts even with defaults. Keep
  `functions/.env.local` (param values: `MAIL_PROVIDER`, `MAIL_FROM`, …) and
  `functions/.secret.local` (`BREVO_API_KEY`, `RESEND_API_KEY` — dummy values fine) present.
  Emulator dotenv order: `.env` → `.env.<projectId>` → `.env.local`.
- The functions emulator does **not** hot-add new trigger functions — adding a trigger needs
  a full `emulators:start` restart, which wipes data → re-run `seed.mjs` +
  `make-test-accounts.mjs`.

**Deploy**

- `firebase.json` functions `ignore` must NOT contain `lib` — it once stripped the compiled
  output and every function failed to start (15 KB upload).
- Deploy-time param/secret resolution hits the **real** project: secrets must exist in Secret
  Manager (placeholders `BREVO_API_KEY`/`RESEND_API_KEY` were created — replace with the real
  Brevo key via `firebase functions:secrets:set`), and `functions/.env` supplies `MAIL_*`.
- **Scheduled functions need an App Engine app** in the project (Cloud Scheduler anchor) —
  created in `europe-west3`; redeploy `--only functions` afterwards if it fails with a
  Scheduler error.
- Transient "Cloud Runtime Config" errors happen — deploy `--except functions` first, retry.
- Batch `functions:delete` hits a flaky `adminSdkConfig` endpoint — delete one-by-one
  (`scripts/delete-legacy-functions.mjs` exists for the pattern).
- `firebase functions:artifacts:setpolicy` already run — AR cleans images >1 day. Re-run for
  new projects (the farmfresh legacy functions billed via accumulated AR images + scheduled
  invocations).
- `functions/tsconfig.json` compiles `packages/shared/src` into `functions/lib` — keep shared
  free of browser-only APIs and node_modules imports except zod.
- **Callables 403 from Google Frontend (CORS-looking error, `internal [0]`)** = empty Cloud
  Run invoker IAM. Every gen2 service needs `allUsers`/`roles/run.invoker` — all 31 were
  found stripped (2026-12-20). Verify after function deploys: `curl -X OPTIONS <fn url>` → 204.
- **Second hosting site (`gv-shop`)** serves `apps/web/dist-goliamo-vranovo` — build via
  `node scripts/build-brand.mjs <brand>`; its domain must be in Auth `authorizedDomains`
  for signInWithPopup; both sites share the one `(default)` DB (no brand scoping).

**Prod access without console**

- firebase-tools' stored OAuth token (`~/.config/configstore/firebase-tools.json`,
  refresh→access token) authorizes REST calls to firebase.googleapis.com /
  firestore.googleapis.com / secretmanager.googleapis.com / appengine.googleapis.com /
  identitytoolkit.googleapis.com / run.googleapis.com —
  this is how the project was provisioned (Firestore DB, App Engine, secrets) without
  console clicks. `seed.mjs` accepts the same token via `FIREBASE_CLI_TOKEN`.
- firebase-admin's Firestore client REJECTS the raw token credential — prod scripts
  (`seed*`, `backup*`) fall back to `applicationDefault()`; gcloud ADC on this machine
  works even when the gcloud account credentials themselves are expired.

**Firestore/app specifics**

- `slots` docs use `zoneIds` (array), not `zoneId` — query with `array-contains`.
- Delivery zones have minimum order € values — test orders must exceed them (the e2e sizes
  the order dynamically from product price for this reason).
- i18n lives in `brands/<brand>/i18n/{bg,en}.json`, loaded via `import.meta.glob` in
  `apps/web/src/i18n/index.ts` — NOT `apps/web/src/i18n`.
- `brand.json` `features` flags drive behavior: `guestCheckout`, `phoneVerification`,
  `adminSessionMinutes` (admin idle-timeout), `showBgnDual`, `cutsDiagram`
  (pork-cuts hero vs `hero.image` photo hero on Home), `pickup` + `storeLocator`
  (click & collect — both default off), `variableWeight` (default true — false
  puts the brand on the fixed-price pipeline: WeighIn nav/weight fields hidden,
  `weighing` status rejected, `delivered` auto-fills totals; needs the
  `settings/shop.variableWeight` twin for `advanceStatus`), `perishableGoods`
  (default true — false shows 14-day-withdrawal wording on `/terms` + checkout),
  `ordering` (default true — false = catalog-only: no cart/checkout/orders
  routes, ordering admin nav hidden; pair with `settings/shop.orderingEnabled`
  for server-side rejection). Top-level `cfBeaconToken` injects a
  Cloudflare RUM beacon at build; top-level `fonts: [<url>]` injects font
  `<link>`s + preconnects (preferred over CSS `@import` — render-blocking), and
  `hero.image` gets a `<link rel="preload">` for LCP discovery.
- Two service workers coexist: PWA `sw.js` (workbox generateSW) +
  `apps/web/public/firebase-messaging-sw.js` (static; firebase config passed via
  the registration-URL `?config=` query so one file serves all brands). Push is
  off unless `vapidKey` is set in `brands/<brand>/firebase.ts`; FCM isn't emulated.
- Cookie consent is `localStorage['tm_consent_v1']` (`lib/consent.ts`). The RUM
  beacon loads ONLY after `consent.analytics` — never re-add a static tracker
  script to index.html; new third-party trackers need a new consent category
  (bump `v`). Webfonts must be self-hosted under `assets/fonts/` (see gv
  `theme.css` @font-face) or disclosed — Google Fonts links leak visitor IP.
- `firestore.rules` changes hit the LIVE storefront — test against emulators first.
- Emulator data is ephemeral — restart = reseed. `seed.mjs` and
  `seed-brand.mjs` share the same collections — last run wins.

**Lighthouse** (this machine): chrome-launcher EPERMs — launch headless Chrome with
`--remote-debugging-port=9222` manually, attach `lighthouse --port=9222` or the Node API.
Latest gv-shop (2026-12-21, mobile): Perf 82 / A11y 96 / BP 100 / SEO 100 —
`lh-report-gvshop4.json`. Perf was 61 before the chunking pass (main 1.07MB→
612KB: lazy firebase storage/functions/messaging, lazy non-home pages,
vendor-react/router/i18n manualChunks, hero preload, brand `fonts` <link>s).

## 6. Current state (2026-12-20)

- Three hosting sites on `total-meat`: `total-meat.web.app` (`app`),
  `goliamo-vranovo-shop.web.app` (`gv-shop`, real GV storefront),
  `goliamo-vranovo-demo.web.app` (`gv-demo`, static preview). **Shared DB, no
  brand scoping — prod currently holds the GV catalog; both shops show it.**
- Deployed: hosting + rules + indexes + all 31 functions (`europe-west3`),
  incl. `sendMail`, `dailySlotRollover`, `saveFcmToken`, pickup-point callables.
  Cloud Run invoker IAM repaired (allUsers) — was 403ing every callable.
- Google sign-in works on both storefronts (authorized domains, CSP, SW
  `/__/` denylist, profile-schema fixes all landed 2026-12-20).
- Pending on operator (see `DEPLOY.md`): real Brevo API key; enable Phone auth
  provider (Google done); brand the auth email templates; first staff
  `staff/{uid}` doc; `vapidKey` for FCM push; `cfBeaconToken` for RUM;
  custom domain optional.
- Franchise scoping LIVE 2026-12-20 (`deliveryZones.pickupPointId`,
  `order.storeId`, staff `storeIds`; rules + callable enforcement) —
  deployed incl. rules + 2 composite indexes; scoped staff are
  `orders.*` / `jobs.*`-only (enforced in `requirePerm`). Pre-existing
  orders lack storeId (global-staff only). Runbook:
  `docs/FRANCHISE-ONBOARDING.md`.
- White-label Phases 1–3 shipped 2026-12-22 (`docs/WHITELABEL.md`): flat
  `products[].variants[]` + `variantId`/`variantName` order-line snapshot,
  `variableWeight` + `perishableGoods` brand flags (both default true = unchanged
  meat behavior), `/terms` page fed by `settings/shop.legal`, `returned` order
  status, `docs/legal/dpa-template.md`. All additive — variant-less products
  and meat flow untouched (e2e section 12 covers the new paths).
- Self-service spec (`docs/SELF-SERVICE.md`) + build step 1 shipped same day:
  `features.ordering` flag + `settings/shop.orderingEnabled` twin (catalog-only
  mode) and `products[].allergens[]` (EU FIC 14-allergen enum → menu
  compliance). Control plane + ops frontend shipped 2026-12-23: `apps/ops`
  live at https://platform-ops.web.app (signup → verify → provisioning →
  dashboard), 5 callables + sweeper on `platform-ops-tm` (deploy from `ops/`,
  see DEPLOY.md §Ops control plane), `createOwnerAccess` provisioner step
  mints silo owner logins. Pending: Vertex publisher-model access — billing
  account is flagged prepay-required for Gemini, so every model 404s until
  prepay credits exist or the account graduates to postpaid (DECISIONS.md
  2026-12-23 has the full diagnosis; ops console falls back to presets).
- Known gaps: prod auth contains the `terrythemeat@duck.com` test account with a
  random password.
- GDPR Art. 17 erasure landed 2026-12-21: `deleteAccount` callable
  (self-service + `customers.manage`), Profile danger zone with re-auth,
  CustomersAdmin Erase. Split-by-status orders; `account.erasure` audit
  entries; guest erasure = manual runbook (DEPLOY.md).
- Jobs feature landed 2026-12-22: public `/jobs` page + `jobs`/
  `jobApplications` collections, `jobs.manage` perm (global staff = all
  postings; scoped staff = own store only via the same `storeIds` scoping as
  orders — `requirePerm` relaxed to `orders.*` + `jobs.*`). Public
  `applyForJob` callable (no auth). Applicant retention = `deleteAfter` +
  `mail.expiresAt` purged inside `dailySlotRollover` (Bulgaria PDPA 6-month
  limit); `pay` field required (EU Pay Transparency Directive).
