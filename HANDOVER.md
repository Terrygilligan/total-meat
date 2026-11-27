# Handover — see docs/handover/

**Start at [`docs/handover/INDEX.md`](docs/handover/INDEX.md)** — it is the
navigation hub every agent and reviewer should read first.

| File | Contents |
|---|---|
| `AGENTS.md` (root) | Permanent agent instructions — invariants, commands, definition of done, behavior rules |
| `docs/handover/INDEX.md` | Navigation hub, reading order, open work queue |
| `docs/handover/CURRENT-STATE.md` | What's live, what's pending, cost posture, known gaps |
| `docs/handover/continuity/gotchas.md` | Environment faults + architectural traps (symptom → cause → workaround) |
| `docs/handover/continuity/onboarding.md` | Fresh-agent setup checklist |
| `docs/handover/continuity/operations.md` | Cost/incident/deploy operating procedures |
| `docs/handover/continuity/BUS-FACTOR.md` | The doc-maintenance triggers — when to update what |
| `docs/handover/log/YYYY-MM.md` | Dated session entries — **append-only, never edited** |

Living spec docs stay in `docs/`: `MODEL.md` (data model), `DECISIONS.md`
(locked decisions), `DEPLOY.md` (provisioning/deploy runbook).

Rules for log entries: append a `### YYYY-MM-DD` section at the bottom of the
current month's file. Do not edit earlier entries — corrections are new dated
entries.
