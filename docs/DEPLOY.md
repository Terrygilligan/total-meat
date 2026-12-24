# Deploy checklist — `total-meat` project

## Status: LIVE at https://total-meat.web.app (2026-11-27)

Provisioned via API (no console clicks needed): Firestore API enabled,
`(default)` DB created in `europe-west3`, Secret Manager API, App Engine
app `europe-west3` (required for Cloud Scheduler), `BREVO_API_KEY` +
`RESEND_API_KEY` placeholder secrets, Artifact Registry 1-day cleanup policy.

Deployed: hosting, `firestore.rules`, `firestore.indexes.json`,
`storage.rules`, all 31 functions (`europe-west3`), `dailySlotRollover`
scheduler job (00:30 Europe/Sofia). Seeded: 6 categories, 10 products,
2 zones (Павликени + villages), 14 slots, settings, loyalty, WELCOME10,
email templates.

## Gotchas hit during deploy (fixed)

- **Callables 403 with no CORS headers:** after a deploy, all `onCall` endpoints
  returned `403 Forbidden` from Google Frontend (before reaching the function) —
  the Cloud Run services had empty invoker IAM. Callable functions must be
  publicly invocable (auth is enforced inside via `request.auth`). Check with
  `curl -X OPTIONS https://europe-west3-total-meat.cloudfunctions.net/<fn>`; fix
  by adding `roles/run.invoker` for `allUsers` to each
  `run.googleapis.com` service in `europe-west3` (`:getIamPolicy`/`:setIamPolicy`
  via the firebase CLI token works when gcloud creds are expired).
  `scripts/check-run-iam.mjs` audits all services in one pass (`--fix` repairs).
  Exception: scheduled functions (`dailySlotRollover`) legitimately bind invoker
  to the compute SA only — OPTIONS→403 is EXPECTED there, not the trap.

- `firebase.json` `functions.ignore` must NOT include `lib` — the compiled
  output has to upload (Cloud Build doesn't run tsc).
- `functions/.env` supplies `MAIL_PROVIDER`/`MAIL_FROM` — without it deploy
  prompts on stdin (gitignored).
- Scheduled functions need an App Engine app before Cloud Scheduler works.
- `functions:artifacts:setpolicy` — cleanup policy is separate from deploy;
  already set for europe-west3.

## Remaining console actions (user)

1. ~~**First staff account**~~ — DONE 2026-12-21 via
   `scripts/create-owner-staff.mjs <uid> <email> <name>` (gcloud ADC, bypasses
   client-write rules; `owner` can't be granted via callables/console script
   otherwise). Owner = the Google-sign-in account. Reuse the script for any
   future owner; normal staff go through Admin → Staff instead.
2. **Brevo API key** — `firebase functions:secrets:set BREVO_API_KEY`
   (secrets exist with placeholder values now; mail marks ERROR until set).
   Update `MAIL_FROM` in `functions/.env` to your verified sender, redeploy.
3. **Google provider** — Authentication → Sign-in method → enable Google.
4. **Phone provider** — enable when guest-COD OTP goes live.
5. **Auth email templates** — Authentication → Templates: verification email
   landed in Junk with "project-729269065760" sender — set display name +
   customize subject/body (custom SMTP via Brevo relay later improves delivery).
   (Password-reset emails use the same templates — forgot-password is wired in-app.)
6. **FCM Web Push key** (optional, enables order-status push) — console →
   Project settings → Cloud Messaging → Web Push certificates → generate key pair →
   paste the key as `vapidKey` in `brands/<brand>/firebase.ts`. Empty = push off.
7. **Cloudflare RUM** (optional) — create the RUM site via cf/API, then set
   `cfBeaconToken` in `brands/<brand>/brand.json`; vite injects the beacon at build.
8. **Custom domain** (optional) — Hosting → add domain, update `siteUrl`
   derivation in `apps/web/vite.config.ts` if it differs from `<id>.web.app`.

## Backups

On-demand JSON dump (decision in `DECISIONS.md` — no standing GCS bucket):

```
FIREBASE_ACCESS_TOKEN=<token> node scripts/backup-firestore.mjs --prod
# token = firebase-tools refresh→access exchange, same as seed.mjs (AGENTS.md §5)
# output: backups/<project>-<timestamp>.json (gitignored)
```

## Stakeholder previews

`scripts/new-brand.mjs` emits `preview/<brand>/` + a firebase.json hosting target.
Deploy it (to whichever project hosts previews — total-meat so far):

```
firebase hosting:sites:create <brand>-demo
firebase target:apply hosting <brand>-demo <brand>-demo
firebase deploy --only hosting:<brand>-demo   → https://<brand>-demo.web.app
```

Remove later with `firebase hosting:sites:delete <brand>-demo` + drop the
firebase.json/.firebaserc entries.

## Second storefront site (goliamo-vranovo-shop)

The GV brand is deployed as a second hosting target `gv-shop` on this project
at https://goliamo-vranovo-shop.web.app, served from `apps/web/dist-goliamo-vranovo`.
Both sites share the project's single `(default)` Firestore DB — there is no
brand scoping, so whichever catalog was seeded last is what BOTH storefronts
show (currently the GV catalog; restore TM with
`CONFIRM=yes GCLOUD_PROJECT=total-meat node scripts/seed.mjs --prod`).

Build the bundle with `node scripts/build-brand.mjs <brandId>` — it writes
`apps/web/dist-<brandId>` (`dist` for total-meat) with the correct `BRAND` env.
A bare `firebase deploy` releases ALL hosting targets, so every target's dist
dir must exist: run `npm run build` (total-meat) and
`node scripts/build-brand.mjs goliamo-vranovo` before a full deploy, or scope
with `--only hosting:app` / `--only hosting:gv-shop`.

New storefront sites also need their domain in Firebase Auth
`authorizedDomains` (`signInWithPopup` throws `auth/unauthorized-domain`
otherwise) — PATCH `identitytoolkit.googleapis.com/v2/projects/<p>/config`
with the full list including `<site>.web.app` + `<site>.firebaseapp.com`.

## GDPR erasure — manual guest path

Registered customers self-delete in Profile → Delete account (`deleteAccount`
callable); staff erase a customer for off-app requests via Admin → Customers →
Erase (`customers.manage`). Both paths write an `account.erasure` audit entry.

Guest orders have no uid, so the callable can't key on them. For a guest
Art. 17 request: find the orders by phone/order number (Firestore console or
gcloud ADC + admin SDK), then manually scrub non-delivered orders
(`customer.displayName` → 'Erased customer', `customer.phone` → '',
`delivery.address` removed) and record the action in `auditLog`. Delivered
orders keep their billing snapshot — statutory tax retention.

## Job applications — erasure & retention

Job applicants are not auth accounts, so `deleteAccount` can't key on them.
Early-erasure requests are handled by staff in Admin → Jobs → Applications → ✕
(`jobs.manage`). Retention is automatic: every application carries
`deleteAfter` (submission + ~6 months, Bulgaria PDPA Art. 25k) and
`dailySlotRollover` purges expired `jobApplications` plus `mail/` docs whose
`expiresAt` has passed — that field is only set on applicant-notification
mail today.

## Ops control plane — `platform-ops-tm` project

Self-service signup surface: `apps/ops` (vite+react) → Firebase Hosting site
`platform-ops` (https://platform-ops.web.app) + `ops/functions` (5 callables +
`dailyClientSweep` scheduler, europe-west3). Separate firebase workspace —
deploy from `ops/`:

    firebase deploy --project platform-ops-tm            # all targets
    firebase deploy --only functions --project platform-ops-tm
    firebase deploy --only hosting --project platform-ops-tm

Hosting quirk: `public` must live inside `ops/`, so predeploy runs the
`apps/ops` build then `scripts/sync-ops-dist.mjs` copies `apps/ops/dist` →
`ops/hosting-public` (gitignored).

Params/secrets on `ops/functions`:

- `.env` — `MAIL_FROM`, `DRAFT_MODEL` (`gemini-2.5-flash-lite`),
  `DRAFT_LOCATION` (`europe-west4`; ew3's publisher catalog lacks flash-lite).
- `.env.local` — same params for emulator runs (unresolved defineStrings
  block forever on a stdin prompt in non-TTY shells).
- Secret Manager — `TURNSTILE_SECRET_KEY`, `BREVO_API_KEY` (placeholders
  until public launch; `.secret.local` carries the CF always-pass test key —
  never upload it as a real secret).

`generateSiteDraft` runs on `DRAFT_PROVIDER` — **`cfai` (current)** =
Cloudflare Workers AI free tier via REST (needs only Secret Manager
`CF_AI_TOKEN`, a dashboard-created Workers AI token on acct `81ad5ec…`;
~10k neurons/day). **`vertex` (dormant)** = Gemini on platform-ops-tm:
`aiplatform.googleapis.com` enabled, `roles/aiplatform.user` on
`866614126936-compute@developer.gserviceaccount.com`,
`roles/aiplatform.serviceAgent` on
`service-866614126936@gcp-sa-aiplatform.iam.gserviceaccount.com`
(`generateServiceIdentity` creates the agent but does NOT auto-bind the role
— bind it via setIamPolicy). With all that done, publisher models still 404
`does not have access` because the shared billing account
(`01670C-BAAF2E-8FBC8A`) is flagged **"Prepay billing is required"** for
Gemini access (AI Studio → Billing) — unblocks when prepay credits exist
or the account graduates to postpaid. Verify with `scripts/_vprobe.mjs`
(200 = live), `scripts/ops-draft-live-test.mjs` (prod draft call), or
`scripts/check-ops-iam.mjs` (invoker + OPTIONS audit).
