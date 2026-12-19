# Current state — 2026-11-27

## Live

- **Storefront:** https://total-meat.web.app (Firebase project `total-meat`)
- **GV demo preview:** https://goliamo-vranovo-demo.web.app — static landing
  mockup (`preview/goliamo-vranovo/`) for the Golyamo Vranovo stakeholder
  pitch; separate hosting site, `gv-demo` target in firebase.json. Not a
  functional shop — landing page only. **Approved by stakeholders 2026-12-18.**
- **GV brand (Stage B, built — local only):** `brands/goliamo-vranovo/` is a
  full brand config (theme.css in their palette, logo webp→svg, i18n,
  12-product `seed.catalog.json` with Sofia+Ruse zones). Render verified in
  dev via `BRAND=goliamo-vranovo npm run dev` + `scripts/seed-brand.mjs`.
  NOT deployed — needs its own Firebase project (Stage C, DEPLOY.md runbook).
- **Repo:** `origin = https://github.com/Terrygilligan/total-meat.git` (initial
  commit pushed 2026-11-27; folder was not versioned before that)
- **Region:** everything `europe-west3` — Firestore `(default)`, Storage
  `total-meat.firebasestorage.app`, all 28 functions, App Engine anchor, Scheduler.
- **Deployed:** hosting, Firestore rules + indexes, storage rules, functions.
- **Functions of note:** `sendMail` (mail collection → Brevo REST),
  `dailySlotRollover` (scheduled 00:30 Sofia via Cloud Scheduler),
  `placeOrder` (enforces email verification for registered users, phone OTP
  for guests), `onOrderWritten` (queues status-change mail), plus the admin
  upsert/delete callables.
- **Seeded prod data:** 6 categories, 10 products (pork-only launch: 5 live —
  кайма, плешка, ребра, кебапчета, луканка — all with images + detail fields;
  5 non-pork hidden via `available:false`), 2 delivery zones
  (Pavlikeni + villages), 14 slots, settings, loyalty rules, WELCOME10 promo,
  email templates.
- **Catalog media:** ~91 photos uploaded to `catalog/products/` in Storage
  (public-read, token-free URLs); hero shows the localized pork-cuts diagram
  (`PorkCutsDiagram.tsx`, public-domain `British_Pork_Cuts.svg` via `?raw`).
- **Storefront deployed features:** pork cuts hero diagram, product details
  card (origin/storage/cooking tips/best-for chips), continue-shopping
  button, no landing category chips, footer nowrap fix.
- **Uncommitted-then-committed feature wave (this session, NOT yet deployed):**
  - **Click & collect** (`pickupPoints` collection, `delivery.type` pickup|delivery,
    slots shared via `pickupPointIds`, DeliveryAdmin CRUD, Leaflet store locator,
    checkout toggle) — flags `pickup`/`storeLocator` off for total-meat, on for GV.
  - **Per-line cut instructions** (`OrderItem.note` + cart input) and a printable
    **delivery manifest** in DeliveryAdmin.
  - **EN data completeness:** localized `{bg,en}` email templates (flat-string
    fallback preserved), `order.locale` captured at checkout, EN descriptions in
    both seeds, dual-locale template editor in SettingsAdmin.
  - **Forgot-password** flow (LoginPage reset mode) and **FCM push** plumbing
    (`saveFcmToken`, push in `onOrderWritten`, `firebase-messaging-sw.js`) — off
    until `vapidKey` is set. **RUM beacon** injection via `brand.json cfBeaconToken`.
  - **Platform scripts:** `cost-check.mjs` is multi-project; new
    `backup-firestore.mjs` (on-demand JSON dump) and `preview/_template/` +
    `new-brand.mjs` preview scaffolding.
  - Local function count is now **31** (28 prod + saveFcmToken +
    upsertPickupPoint + deletePickupPoint) — a functions deploy is pending.
- **e2e:** 14 checks, all passing (incl. pickup order + line note).

## Cost posture

`npm run cost-check` → ALL CLEAR as of 2026-11-27: 28 Cloud Run services all
scale-to-zero, one Scheduler job, App Engine app exists but zero services,
gcf-artifacts 0.00 GB (1-day cleanup policy set). Only standing costs:
Secret Manager versions (negligible) + Scheduler invocations. Run the check
first thing each session — exit 1 = something is billing.

## Known gaps / pending

- `BREVO_API_KEY`/`RESEND_API_KEY` exist in Secret Manager as **placeholders** —
  mail delivery fails 401 until a real key lands.
- Google + Phone auth providers written but **not yet enabled in console**.
- Auth email templates unbranded (default Firebase sender → lands in Junk).
- No first staff account yet (`staff/{uid}` doc needed after sign-up).
- Prod auth contains test account `terrythemeat@duck.com` (random password).

## Accounts

- Emulator: `owner@test.local`/`password1` (staff), `customer@test.local`/`password1`
  (orders #1007 placed, #1008 delivered, addresses, 45 loyalty pts) — recreated
  by `scripts/make-test-accounts.mjs` after each emulator restart.
- Prod: `terrythemeat@duck.com` — created by the email-verification smoke test;
  mail delivered (to Junk — branding fix pending).

## Lighthouse (2026-11-27, localhost/emulator)

Perf 76 / A11y 100 / BestPractices 77 (Google sign-in cookie — inherent) /
SEO 100 / CLS 0. Report: `lh-report.json`. Re-run on prod for real numbers.

## Sibling projects — do not touch from here

`farmfresh-5e95e` hosts unrelated live apps (Utility Hub, Games Hub). Its
31 orphaned legacy meat functions were deleted 2026-11-27. This repo deploys
ONLY to `total-meat`. A committed `*-firebase-adminsdk-*.json` key still sits
in the `meatorderingapp` repo — needs removal + rotation (operator item).
