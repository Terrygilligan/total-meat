# Handover — apps/ops frontend (the signup surface)

**STATUS 2026-12-24: BUILT + DEPLOYED + DRAFT LIVE.** `apps/ops` is live at
https://platform-ops.web.app; all 5 ops callables deployed incl.
`generateSiteDraft` — **working via `DRAFT_PROVIDER=cfai`** (Cloudflare
Workers AI free tier, llama-3.3-70b, token in Secret Manager `CF_AI_TOKEN`).
The Vertex path remains dormant: publisher-model access is gated by the
**billing account's prepay requirement** — `01670C-BAAF2E-8FBC8A` is flagged
"Prepay billing is required" for Gemini access, so every model 404s on ops
AND prod projects until prepay credits exist or Google graduates the account.
All project-side Vertex config is done (API, service agent, IAM, AI Logic
providers) — flipping back is `DRAFT_PROVIDER=vertex`, no code change.

Written 2026-12-23 at the clean break: provisioner + control plane + lifecycle
all proven e2e (commit `4c09c15`). Next build = `apps/ops` — the public-facing
cafeteria: preset gallery → signup → provisioning status → owner dashboard.

## The backend is DONE and verified — don't rebuild it

(2026-12-23 backend deltas that landed alongside the frontend: the runner's
final checkpoint now writes `status:'trial'` + `trialEndsAt` instead of the
orphaned `'live'` — sweeper treats legacy `'live'` docs as trials and
backfills `trialEndsAt`; new `createOwnerAccess` step in
`scripts/provisioner/steps/owner-access.mjs` creates the silo owner account
idempotently (`getUserByEmail` → `createUser` on `user-not-found`), writes
`staff/{uid}` `{permissions:['owner'],active:true}` and stores a
`generatePasswordResetLink` in `ctx.ownerSetupUrl` — **links expire ~1h**, the
dashboard labels it and falls back to the silo's `/login` forgot-password
flow; `scaffoldBrand`/`seedBrand` accept `spec.themeCss`/`spec.seed` overrides
from the clients doc.)

**Registry** = `clients/{slug}` docs on `platform-ops-tm` (Firestore,
europe-west3). Rules: `allow write: if false` + owner-read only
(`request.auth.uid == resource.data.ownerUid`). The frontend reads its own
doc directly via the client SDK — no read callable needed; poll
`clients/{id}` for `provisioningStep`/`status`/`siteUrl`/`ctx.siteUrl`.

Doc schema (as written by `startProvisioning` + the runner):

```
slug (doc id), projectId "<slug>-tm", displayName, ownerUid, ownerEmail,
presetId, spec {brandJson, settings}, design {kind:'preset'|'generate',
  prompt?, decision?, attempt?, stitchScreen?},
status: 'provisioning'|'live'|'trial'|'suspended'|'archived'|'deleted'|'failed',
provisioningStep: 'queued'|stepName|'done'|'lifecycle:<name>',
lastError, failedStep, leaseExpiresAt, siteUrl, liveAt, trialEndsAt,
events[] {at,type,detail}, ctx { webConfig, lifecycle{exportPath,...},
  platformVersion, exportRequested }, createdAt, updatedAt
```

**Runner** = `scripts/provision-run.mjs --watch` polls `status=='provisioning'`
every N s, claims lease, provisions, writes `status:'live'` on success /
`'failed'` on error (fail-closed — a human flips back to 'provisioning' to
retry). The ops frontend NEVER provisions — it only writes the clients doc
via `startProvisioning` and polls. Runs locally during dev.

## Ops callables (deployed on platform-ops-tm, europe-west3)

Source: `ops/functions/src/callables/`. All `onCall`.

| Fn | Input | Returns | Notes |
|---|---|---|---|
| `startProvisioning` | `{displayName, slug?, presetId, brandJson?, settings?, turnstileToken, design?{kind:'preset'\|'generate',prompt?}}` | `{clientId, status}` | Requires `email_verified`; Turnstile siteverify; slug regex `^[a-z][a-z0-9-]{2,28}[a-z0-9]$`; slug doc `create()` = atomic uniqueness → `already-exists`; cap `MAX_ACTIVE=5` → `resource-exhausted` |
| `approveDesign` | `{clientId, decision:'ship'\|'regenerate'\|'preset', presetId?}` | `{ok}` | Owner-only; 'preset' requires presetId |
| `requestExport` | `{clientId}` | `{ok, note}` | Owner-only; sets `ctx.exportRequested` — the runner performs the actual dump |
| `dailyClientSweep` | (schedule 06:00 Europe/Sofia) | — | T-3/T-1 warn mails → T-0 export flag + hosting delete → T+7 project delete → T+37 scrub |

**Gap to be aware of:** sweeper's `suspendSilo`/`archiveSilo` are the thin
in-function versions (hosting delete, project delete). The *verified*
export→manifest→sha256→verify path lives in the provisioner's
`scripts/provisioner/steps/lifecycle.mjs` (`runLifecycle`, `--teardown`
mode). The sweeper flags `ctx.exportRequested` for the runner — wiring the
runner to notice that flag and run `exportSilo` is a known TODO, or the
sweeper can call the runner's lifecycle. Either way, do NOT let the frontend
trigger lifecycle directly.

## Firebase config for apps/ops

`platform-ops-tm` is a real project — get its web config:
`firebase apps:sdkconfig web <appId> --project platform-ops-tm` (or create a
web app on it). Auth: email+password enabled? **CHECK** — the ops project was
provisioned by hand; if email/password isn't on, add via identitytoolkit
(same `configureAuth` step pattern as the provisioner, or console).

## Gallery inputs — all local, no API

- `presets/<slug>/mockup.html` + `mockup.png` — 13 presets, gallery
  prototype at `presets/index.html` (open it; it's the visual spec).
- `presets/<slug>/theme-draft.css` — distilled theme tokens per preset
  (`scripts/distill-theme.mjs`). The signup preview pane can render the
  token palette directly.
- Preset ids used so far are dir names; the spec's preset catalog lives in
  `docs/SELF-SERVICE.md` §"cafeteria".

## Flow per spec (SELF-SERVICE.md)

1. Gallery → pick preset (or "describe my business" = generate path)
2. Signup: email+password, verify email, Turnstile widget, guest-browse
   allowed until authenticated (user decision 2026-12-22)
3. `startProvisioning` → status page polling `clients/{id}` —
   steps map to friendly labels (21 steps; step names in
   `scripts/provisioner/index.mjs`)
4. `live` → dashboard: siteUrl, admin URL (`<siteUrl>/admin`), export
   button (`requestExport`), trial countdown (`trialEndsAt`)
5. Generate path: Gemini draft callable `generateSiteDraft` BUILT
   (`ops/functions/src/callables/draft.ts`): Vertex REST
   `generateContent` via `accessToken()` (keyless SA auth, `DRAFT_MODEL`=
   `gemini-2.5-flash-lite` + `DRAFT_LOCATION`=`europe-west4` params —
   ew3's catalog doesn't serve flash-lite), `responseMimeType:'application/json'` + schema,
   Zod-validated `{suggestedPresetId, displayName, tagline{bg,en},
   themeVars, products[4-6]}` + post-Zod WCAG 4.5:1 luminance clamp on
   themeVars, `HttpsError('failed-precondition')` on Vertex 403/404.
   Runtime **Stitch** generation intentionally dropped (flaky Labs API,
   4-min async, doesn't fit a callable). `approveDesign` gate → provision
   on Approve ONLY (decided: provision never runs pre-approval —
   abandoned-preview churn guard)

## Secrets (placeholders on platform-ops-tm — swap real values at public launch)

- `TURNSTILE_SECRET_KEY` — needs a real Turnstile site (CF dashboard,
  widget goes on the signup form; siteverify already coded)
- `BREVO_API_KEY` — for sweeper warn-mails + export-ready mail
- Set via `firebase functions:secrets:set --project platform-ops-tm`

## Conventions to follow

- `apps/ops` is a vite+react workspace sibling of `apps/web` — same stack,
  own `brand`-less simple styling (it's OUR console, not white-label).
- Reuse nothing visual from the storefront; keep it lean.
- i18n: ops console can be EN-first (owner-facing, beta), BG optional.
- `ops/functions` is a separate firebase project workspace (own
  `ops/.firebaserc`, `ops/firebase.json`, `ops/firestore.rules`) — deploys
  with `firebase deploy --project platform-ops-tm` from `ops/`, needs
  `.env`/`ops/functions/.env` with `MAIL_FROM`.
- Windows/WSL gotchas: Windows node via `/mnt/c/Program Files/nodejs/node.exe`;
  `.cmd` shims need `shell:true` in spawn; heredocs pre-expand `$`/backticks.
