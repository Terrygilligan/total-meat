# Handover index — Total Meat platform

Reading order for any new agent or reviewer:

1. `AGENTS.md` (repo root) — permanent instructions: invariants, commands,
   definition of done, agent behavior rules, top gotchas.
2. `docs/MODEL.md` — data model (collections, fields, enums).
3. `docs/DECISIONS.md` — locked product/architecture decisions.
4. `docs/handover/CURRENT-STATE.md` — what's live, what's pending.
5. `docs/handover/continuity/gotchas.md` — before touching emulators or deploy.
6. `docs/DEPLOY.md` — provisioning + deploy runbook.
7. `docs/FRANCHISE-ONBOARDING.md` — how to bring a new store/franchise online:
   access tiers, permission sets, scoped-staff limits.
8. `docs/WHITELABEL.md` — white-label service spec: commercial model (setup +
   annual care), silo topology, vertical flags/variants roadmap. **Phases 1–3
   shipped 2026-12-22** (product variants, `variableWeight` + `perishableGoods`
   flags, `/terms` + `settings.legal`, DPA template); Phases 4–5 pending.
9. `docs/SELF-SERVICE.md` — self-service trial spec. **Control plane + silo
   lifecycle + ops frontend SHIPPED 2026-12-23** (platform-ops.web.app live;
   provision→export→suspend→archive verified). Remaining blocker: Vertex
   publisher-model access on platform-ops-tm still provisioning — see
   OPS-FRONTEND.md status banner.
10. `docs/handover/OPS-FRONTEND.md` — contract surfaces + build status for
    apps/ops: callables, clients doc schema, gallery/theme inputs, secrets.

Supporting docs:

- `docs/handover/HIT-BY-A-BUS.md` — takeover runbook if the operator is gone:
  what runs, what access is needed, rebuild steps, data-loss exposure.
- `docs/handover/continuity/onboarding.md` — zero-to-running setup checklist.
- `docs/handover/continuity/operations.md` — cost checks, mail ops, incidents.
- `docs/handover/continuity/BUS-FACTOR.md` — when/what to update in these docs.
- `docs/handover/log/` — dated append-only session log.

## Open work queue (as of 2026-12-20)

Operator items:

- [ ] Real `BREVO_API_KEY` → `firebase functions:secrets:set BREVO_API_KEY`
      (mail marks `delivery.state: ERROR` on the placeholder until then)
- [ ] Authentication → Sign-in method: enable **Phone** provider (Google done)
- [ ] Authentication → Templates: brand verification/reset emails (test mail
      landed in Junk as `project-729269065760`); optional Brevo SMTP relay
- [x] Create first staff doc `staff/{uid}` `{permissions:['owner'], active:true}`
      — done 2026-12-21 via `scripts/create-owner-staff.mjs` (owner = the
      Google-sign-in account); admin tab now live for that uid
- [ ] `vapidKey` in `brands/<brand>/firebase.ts` to turn on FCM push;
      `cfBeaconToken` in `brand.json` for RUM
- [ ] Optional: custom domain

Code items:

- [x] Franchise store scoping — implemented 2026-12-20 (rules + callables +
      admin UI + indexes + GV seed links; see DECISIONS.md)
- [x] Deploy the franchise change to prod — deployed 2026-12-20 (rules,
      indexes, 31 functions, 3 hosting sites); invoker IAM verified —
      callables allUsers, scheduler bound to compute SA (by design);
      `scripts/check-run-iam.mjs` audits in one pass
- [ ] Scoped `staff.manage` (franchisees managing own staff) — optional
      follow-up, see FRANCHISE-ONBOARDING.md "If franchisees must manage
      their own staff later"
- [ ] `terrythemeat@duck.com` prod test account has a random password —
      decide keep or delete (forgot-password flow now exists)
- [ ] TM catalog restore decision: prod DB holds the GV catalog; both
      storefronts show it until `seed.mjs --prod` re-seeds TM data
