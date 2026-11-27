# Operations

## Daily / per-session

- `npm run cost-check` **first thing** — exit 1 means something is billing;
  investigate before other work. Expected clean state: all Cloud Run services
  scale-to-zero, only `firebase-schedule-dailySlotRollover-europe-west3` in
  Scheduler, zero App Engine services, gcf-artifacts < 2 GB.
- Emulator restarts wipe data → re-run `seed.mjs` + `make-test-accounts.mjs`.

## Deploy

- Runbook: `docs/DEPLOY.md`. Sequence: `npm run build` →
  `firebase deploy --project total-meat` → post-deploy smoke (catalog renders,
  place order, mail doc gets `delivery.state`).
- Rules/indexes only: `npm run deploy:rules`.
- After deploy: `npm run cost-check` — new resources are the #1 leak vector.

## Mail pipeline

- `onOrderWritten` queues `mail/{id}` docs → `sendMail` calls Brevo REST →
  writes `delivery.state` (`SUCCESS`/`ERROR`/`PENDING`) on the doc. Check
  errors by querying mail docs with `delivery.state == "ERROR"` in console.
- Key rotation: `firebase functions:secrets:set BREVO_API_KEY` → redeploy
  `--only functions:sendMail` (or all functions).
- Provider swap (Brevo → Resend): one seam in `functions/src/mailSender.ts`;
  `MAIL_PROVIDER` env flips it.

## Catalog images

- Source library (this laptop): `C:\Users\terry\Desktop\mymeatdeliveryapp\assets\images\zmeatmarket_images\`
  — ~90 professional product shots. The `2025*_*` camera photos are NOT for use
  (non-professional); the script excludes them.
- `scripts/upload-images.mjs` — dry-run mapping by default; `--apply` uploads to
  `gs://total-meat.firebasestorage.app/catalog/products/` (public-read per
  storage.rules → token-free `firebasestorage.googleapis.com` URLs) and PATCHes
  product `imageUrls` by `name.bg`. `--skip-upload` to only re-patch.
  Auth via `gcloud auth print-access-token`.
- Admin product form's `imageUrls` field takes these URLs directly for future
  products — browse uploaded names via console → Storage → catalog/products.

## Incidents / history

- **2026-11-27 — farmfresh-5e95e legacy cleanup:** deleted all 31 orphaned
  meat functions incl. `hourlySecurityUpdate` (~720 invocations/mo) + 2 more
  scheduled jobs + AR artifacts. Trigger: functions were billing idle.
  Batch delete API was flaky → one-by-one via
  `scripts/delete-legacy-functions.mjs`. Residual: committed adminsdk JSON key
  in the `meatorderingapp` repo — operator must delete + rotate it.
- **2026-11-27 — total-meat provisioned via API:** Firestore API + DB,
  Secret Manager secrets, App Engine anchor — all created with the
  firebase-tools OAuth token, zero console clicks (see `DEPLOY.md`).

## Backups / DR

Firestore export not yet scheduled — acceptable for pre-launch; add a PITR or
scheduled export before real customer data matters. Recovery = redeploy +
reseed (`seed.mjs --prod`).
