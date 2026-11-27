# Bus-Factor Rule — continuity doc maintenance

These docs are the onboarding and survival guides for the project. Keep them
accurate; they **point** to canonical docs (`AGENTS.md`, `MODEL.md`,
`DECISIONS.md`, `DEPLOY.md`) rather than duplicating detail.

Update the matching file **in the same change** when a trigger fires:

1. **New environment fault or quirk** — IDE/shell/CLI/JDK weirdness → add a
   symptom → cause → workaround entry to `gotchas.md`; if it changes the
   default setup flow, update `onboarding.md` too.
2. **New architectural trap** — a "never do X" rule lands (schema constraint,
   deploy ordering, query shape) → entry in `gotchas.md`.
3. **New operator/cost/incident process** — newly provisioned resource, new
   runbook, billing-behavior change → `operations.md`; new billable anything →
   add a check to `scripts/cost-check.mjs`.
4. **New access requirement** — new provider account, API key, Firebase
   project, or IAM need → `onboarding.md` access checklist.
5. **Deploy process change or deploy incident** — `DEPLOY.md` checklist updates
   in the same commit (or incident follow-up); a drifted checklist routes the
   next deploy into the trap it no longer documents.
6. **State change** — anything in `CURRENT-STATE.md` that moved (deployed
   inventory, pending items, cost posture, gaps) → update it; milestone work →
   dated entry in `log/YYYY-MM.md` (append-only).
7. **Locked decision change** — `DECISIONS.md` + `MODEL.md`, never silently.

Rule of thumb: if a new developer would fail to do their job without knowing
this, it goes in a doc in the same change that created the requirement.
