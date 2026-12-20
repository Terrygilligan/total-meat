# HIT BY A BUS — takeover runbook

If the operator is unavailable, this file is the minimum a successor needs to
keep the platform running and eventually own it. **Nothing secret lives in
this repo by design** — this doc says where access is held, not what it is.

## What is running

| Thing | Where | Cost if unattended |
|---|---|---|
| Firebase project `total-meat` | GCP, everything `europe-west3` | ~€0 (scale-to-zero) |
| Storefronts | total-meat.web.app, goliamo-vranovo-shop.web.app, goliamo-vranovo-demo.web.app | free |
| Firestore `(default)` | europe-west3 | tiny (per-op) |
| 31 Cloud Functions | europe-west3 (gen2/Cloud Run) | scale-to-zero |
| Cloud Scheduler | `dailySlotRollover` 00:30 Sofia | ~free |
| Secret Manager | `BREVO_API_KEY` + `RESEND_API_KEY` (placeholders) | negligible |
| Source | github.com/Terrygilligan/total-meat (private) | free |
| Brevo (email) | placeholder key only — mail dead until real key | free |
| Cloudflare RUM | optional beacon, off until `cfBeaconToken` set | free |

**The site stays up indefinitely with zero intervention.** Nothing bills
meaningfully; mail silently no-ops until a real Brevo key exists.

## Access a successor needs

1. **Google account with owner/editor on GCP project `total-meat`**
   (IAM → grant). From there everything else follows: functions, Firestore,
   hosting, secrets, auth users.
2. **GitHub repo access** (transfer ownership or add collaborator).
3. **Billing account** — project is attached to a billing account; keep it
   linked or functions stop serving (Blaze plan required for Cloud Functions).
4. **Brevo account** (only when real mail is wanted) →
   `firebase functions:secrets:set BREVO_API_KEY`.
5. **Cloudflare account** — only if RUM analytics are wanted; not required
   for operation.

Machine-bound credentials on the operator's PC (firebase CLI OAuth token in
`~/.config/configstore`, gcloud ADC in `~/.config/gcloud`) are **not
portable** — a successor just runs `firebase login` / `gcloud auth
application-default login` on their own machine.

## Rebuild from scratch (worst case: project lost)

```
git clone <repo>; cd total-meat
npm install
# create new Firebase project, provision per docs/DEPLOY.md
firebase login
firebase deploy                 # functions + rules + indexes + hosting
node scripts/seed.mjs --prod    # or scripts/seed-brand.mjs <brand>
```

The **catalog, zones, slots, promos, templates are all reproducible from
seeds.** What is NOT reproducible:

- **Customer accounts** (Firebase Auth users) — no export configured.
- **Orders, user profiles, staff docs** — live data, only recoverable from a
  `backup-firestore.mjs` dump. **Backups are on-demand, not scheduled** —
  run `node scripts/backup-firestore.mjs --prod` periodically; output goes
  to gitignored `backups/`. If this platform gets real customers, automate
  or at least schedule this — it is the single biggest data-loss exposure.
- **Secret values** — placeholders are trivial to recreate; a real Brevo key
  would be lost (recoverable from the Brevo dashboard).

## First-hour checklist for a successor

1. `firebase login` with a Google account that has project access.
2. `npm install`, then `npm run cost-check` — confirms the scale-to-zero
   posture; exit 1 means something is billing.
3. Read `docs/handover/INDEX.md` — it routes to AGENTS.md (invariants +
   commands), MODEL.md, DECISIONS.md, DEPLOY.md, gotchas.md.
4. `node scripts/backup-firestore.mjs --prod` — take a data snapshot
   **before** touching anything.
5. Verify the storefronts load; sign in; check `curl -X OPTIONS
   https://europe-west3-total-meat.cloudfunctions.net/upsertProfile` → 204
   (if 403, the invoker-IAM trap is back — see gotchas.md).

## Non-obvious traps (pointers, details in gotchas.md)

- Callable 403s = empty Cloud Run invoker IAM — see DEPLOY.md/gotchas.md.
- Prod scripts need `applicationDefault()` (gcloud ADC), not the firebase
  CLI token — admin SDK rejects token creds for Firestore.
- Both storefronts share one DB — `seed*.mjs --prod` overwrites whatever
  catalog is live. Know which one you want before running.
- Rules deploys hit the live site instantly — test on emulators first.
- The app looks broken until `functions/.env.local` + `.secret.local` exist
  for emulator runs (dummy values fine).
