# Deploy checklist — `total-meat` project

## Status: LIVE at https://total-meat.web.app (2026-11-27)

Provisioned via API (no console clicks needed): Firestore API enabled,
`(default)` DB created in `europe-west3`, Secret Manager API, App Engine
app `europe-west3` (required for Cloud Scheduler), `BREVO_API_KEY` +
`RESEND_API_KEY` placeholder secrets, Artifact Registry 1-day cleanup policy.

Deployed: hosting, `firestore.rules`, `firestore.indexes.json`,
`storage.rules`, all 28 functions (`europe-west3`), `dailySlotRollover`
scheduler job (00:30 Europe/Sofia). Seeded: 6 categories, 10 products,
2 zones (Павликени + villages), 14 slots, settings, loyalty, WELCOME10,
email templates.

## Gotchas hit during deploy (fixed)

- `firebase.json` `functions.ignore` must NOT include `lib` — the compiled
  output has to upload (Cloud Build doesn't run tsc).
- `functions/.env` supplies `MAIL_PROVIDER`/`MAIL_FROM` — without it deploy
  prompts on stdin (gitignored).
- Scheduled functions need an App Engine app before Cloud Scheduler works.
- `functions:artifacts:setpolicy` — cleanup policy is separate from deploy;
  already set for europe-west3.

## Remaining console actions (user)

1. **First staff account** — sign up in the app, then Firestore console →
   `staff/{uid}`: `{uid, displayName, email, permissions:['owner'], active:true, createdAt}`.
   (Or ask me — I can provision it via the admin token.)
2. **Brevo API key** — `firebase functions:secrets:set BREVO_API_KEY`
   (secrets exist with placeholder values now; mail marks ERROR until set).
   Update `MAIL_FROM` in `functions/.env` to your verified sender, redeploy.
3. **Google provider** — Authentication → Sign-in method → enable Google.
4. **Phone provider** — enable when guest-COD OTP goes live.
5. **Auth email templates** — Authentication → Templates: verification email
   landed in Junk with "project-729269065760" sender — set display name +
   customize subject/body (custom SMTP via Brevo relay later improves delivery).
6. **Custom domain** (optional) — Hosting → add domain, update `siteUrl`
   derivation in `apps/web/vite.config.ts` if it differs from `<id>.web.app`.
