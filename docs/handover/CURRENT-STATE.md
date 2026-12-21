# Current state — 2026-12-20

## Live

- **Storefronts (all on project `total-meat`):**
  - https://total-meat.web.app — TM-branded storefront (`app` hosting target).
  - https://goliamo-vranovo-shop.web.app — GV storefront (`gv-shop` target,
    served from `apps/web/dist-goliamo-vranovo`, built by
    `scripts/build-brand.mjs`).
  - https://goliamo-vranovo-demo.web.app — static landing mockup
    (`gv-demo` target, `preview/goliamo-vranovo/`).
- **SHARED PROD DB — important:** there is no brand scoping. Both storefronts
  read the same `(default)` Firestore and show whichever catalog was seeded
  last — currently the **GV catalog** (6 categories, 12 products, Sofia+Ruse
  zones, 10 pickup points). `total-meat.web.app` therefore displays GV
  products; accepted for the test phase. Restore TM's catalog with
  `CONFIRM=yes GCLOUD_PROJECT=total-meat node scripts/seed.mjs --prod` —
  which then makes the GV site show TM data.
- **Auth:** shared Firebase Auth — Google provider enabled;
  `goliamo-vranovo-shop.web.app`/`.firebaseapp.com` added to
  `authorizedDomains` (PATCH via identitytoolkit REST). Email+Google sign-in
  verified live on the GV site.
- **Functions:** all **31** deployed (europe-west3), incl. `saveFcmToken`,
  `upsertPickupPoint`, `deletePickupPoint`, `sendMail`, `dailySlotRollover`.
  **Cloud Run invoker IAM repaired 2026-12-20** — every callable was 403ing
  (empty invoker policy); `allUsers`/`run.invoker` added to all 31 services.
- **Storefront features live:** click & collect + store locator (GV),
  per-line cut notes, printable manifest, forgot-password, dual-locale
  email templates, EN toggle end-to-end, postcode field on saved addresses,
  **franchise store scoping** (`deliveryZones.pickupPointId` → `order.storeId`
  stamped at placeOrder; staff `storeIds` scope rules reads AND order
  callables — empty = global).
- **Repo:** `origin = https://github.com/Terrygilligan/total-meat.git`.
- **Region:** everything `europe-west3`.
- **e2e:** 21 checks, all passing (incl. pickup order, line note, storeId
  stamping, scoped-staff rules deny/allow matrix).

## Cost posture

`npm run cost-check` → ALL CLEAR as of 2026-11-27: 28 Cloud Run services all
scale-to-zero, one Scheduler job, App Engine app exists but zero services,
gcf-artifacts 0.00 GB (1-day cleanup policy set). Only standing costs:
Secret Manager versions (negligible) + Scheduler invocations. Run the check
first thing each session — exit 1 = something is billing.

## Known gaps / pending

- `BREVO_API_KEY`/`RESEND_API_KEY` exist in Secret Manager as **placeholders** —
  mail delivery fails 401 until a real key lands.
- **Phone** auth provider still not enabled (Google is; flag
  `phoneVerification` stays off).
- Auth email templates unbranded (default Firebase sender → lands in Junk).
- First staff account created 2026-12-21 (owner, Google-sign-in uid) via
  `scripts/create-owner-staff.mjs` — Admin panel accessible.
- `vapidKey` (push) and `cfBeaconToken` (RUM) unset — features stay dark.
- Prod auth contains test account `terrythemeat@duck.com` (random password).
- **Franchise scoping live in prod 2026-12-20** (plan `plan-44f35d3b78255a7a.md`)
  — rules + 2 composite indexes + functions deployed; invoker IAM verified.
  Scoped staff are `orders.*`-only by enforcement in `requirePerm`
  (scope-escape fix shipped same day). Pre-existing orders lack `storeId` →
  invisible to scoped staff (owner/global unaffected); optional backfill.
  GV seed links zone1→point1, zone2→point3. Onboarding runbook:
  `docs/FRANCHISE-ONBOARDING.md`.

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
