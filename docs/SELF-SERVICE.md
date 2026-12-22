# Self-service onboarding spec — the control plane

Status: **spec** (2026-12-22). Extends `WHITELABEL.md` — the commercial model is
unchanged (setup fee + annual care), but onboarding shifts from high-touch
(2–3 day runbook) to **self-service trials**: sign up, get a live shop in
~10 minutes, pay to keep it or let it expire. The `C:\old apps\webhosting`
prototype was reaching for this; this doc is its real architecture.

## The model

```
signup → pick template → name it
      → provisioner builds a dedicated silo (async ~10 min)
      → <slug>.web.app live, trial N days
      → pay (setup + annual)  → active: keep, custom domain, transfer
      → don't pay             → export → suspend → delete (30-day window)
```

"Store and move on" maps to the existing export machinery:
`backup-firestore.mjs` dumps the DB to JSON → project deleted → the JSON *is*
the stored shop. Re-onboard = new silo + restore.

The honest product framing: **"a business site the owner edits themselves."**
The catalog + admin editor is ~70% of the app — ordering is one mode of it,
not the product itself. That framing is what makes the template axis below
possible.

## Templates — the signup picker

The brand system IS the template system: a template = a `brands/` folder
(theme + flags + i18n + seed catalog). Per-template effort is content work,
not code. The picker is **two axes**:

**Axis 1 — mode** (what the site does):

| Mode | Machinery | Notes |
|---|---|---|
| `shop` | Full ordering pipeline | default — `features.ordering: true` |
| `catalog` | Catalog + admin editor only | `features.ordering: false` — hides cart/checkout/orders/slots/zones/promos from nav + routes; owner edits the list themselves (the real value vs a static PDF) |
| `brochure` | Fixed sections only (hero/about/services/gallery/contact) | later — needs a small `sections[]` machinery reusing LocalizedText + admin-editor patterns. **Out of scope:** freeform page-builder — that's Wix's product, and forks the codebase |

**Axis 2 — vertical preset** (flags + theme + seed + i18n only):

| Preset | Flags | Seed |
|---|---|---|
| Weighed goods (meat/fish/cheese/produce) | `variableWeight: true`, `perishableGoods: true` | starter catalog + zones + slots |
| Fixed-price retail (shoes/hives/buckets) | `variableWeight: false`, `perishableGoods: false`, variants | variant'd products, withdrawal terms on |
| Collectibles (stamps/coins) | retail + `stockQty: 1` culture | grade/condition as variant names |
| Restaurant / café / takeaway | `ordering: false` (menu-only) or `ordering: true` + `variableWeight: false` (takeaway) | menu categories as categories, `allergens[]` chips |
| Services (plumber/salon) | `ordering: false` + jobs page as quote-request intake | bookings instead of delivery |

**Restaurant wedge:** EU FIC 1169/2011 requires allergen disclosure on menus —
an `allergens[]` field on products (enum → localized chips, same machinery as
`bestFor`) turns the menu template into a *legally compliant* menu, which most
BG restaurants don't have today.

New flag needed: `features.ordering` (default `true`) — catalog-only mode is
one flag + nav/route gating + the allergen field; ~a day of work, same
additive pattern as everything else.

## Data export — a dashboard button, not a feature request

- **Client's own export** (whole silo: catalog, orders, customers): control-plane
  callable runs the `backup-firestore` dump against the client project →
  download. Also the `archived` lifecycle artifact. Doubles as the anti-lock-in
  sales line: *your data leaves whenever you want.*
- **Spreadsheet export** (orders/customers as CSV for accountants): small
  formatter on the same dump — listed as an addon.
- **End-customer GDPR export/erasure**: already built (`deleteAccount`) for
  the client's users.

## Architecture — control plane, new Firebase project

A dedicated project (suggest `platform-ops`) owns the machinery — marketing
site, signup, dashboard, registry, provisioner. Never inside a client silo.

- **Frontend**: static site on Hosting — marketing/pricing/signup/dashboard.
  Rebuilt on scale-to-zero (the prototype's Express + App Hosting bills while
  idle — rejected). Its plans+addons pricing structure is reusable.
- **Registry**: `clients/{id}` — projectId, slug, status
  (`provisioning|trial|active|suspended|archived|deleted`), template,
  platformVersion, domain, billing refs, trialEndsAt.
- **Provisioner**: control-plane callables + runner that drive the GCP/Firebase
  APIs (same REST path used to provision total-meat by hand):
  GCP project create → `projects.addFirebase` → Firestore `europe-west3`
  (**first** — pins location) → Blaze link on OUR billing → secrets + env →
  hosting site → functions+hosting deploy → seed template catalog +
  `settings/shop` (incl. the `variableWeight` twin) → owner staff account →
  `authorizedDomains` → IAM `allUsers` fix → `functions:artifacts:setpolicy`.

## Automatable vs guided

| Step | Status |
|---|---|
| Project + Firestore + Blaze + hosting + secrets + deploy + seed + auth config | Fully automatable via REST APIs already proven on this machine |
| Trial expiry sweep (warn → suspend → export → delete) | Automatable — scheduled function on the control plane |
| Payments (setup + annual) | Automatable — Stripe/myPOS checkout (prototype had the mock) |
| Trial sender email | Automatable — shared platform sender domain via Brevo |
| Client data export | Automatable — `backup-firestore` dump → download (the `archived` artifact); CSV formatter = addon |
| Custom domain | **Guided at conversion, not trial** — registration is manual (client's name), Cloudflare DNS records are API-automatable once the zone exists |
| Project ownership transfer | Semi-manual — add client IAM owner + billing transfer, or export-and-hand-over |

## Constraints (the hard truths)

1. **Trial silos are ours, not theirs.** Self-service means projects live under
   our GCP account + our Blaze billing. The "client owns the project" promise
   activates at conversion. Contract copy: *we host it during trial, you own it
   once you pay.*
2. **Project quota + 30-day soft-delete.** Accounts start ~5–30 projects;
   trials churn them and dead projects count against quota for 30 days. File
   quota increases *before* launch; the sweeper must actually delete.
3. **Billing risk.** Every trial silo sits on our Blaze card. Guards: low
   `maxInstances` + strict quotas on trial projects (the "fair use" enforcement
   mechanism), per-project budget alerts via the billing API.
4. **Deploy is async.** ~31 functions ≈ 5–10 min per silo — the UX is a
   progress page + "your shop is ready" email, not instant.

## Trial lifecycle

`provisioning → trial → active` — or `trial → suspended` (hosting off at T-0)
→ `archived` (JSON export kept, project deleted at T+7) → `deleted` (gone at
T+37). Sweeper runs on the control plane — warn at T-3 by email.

## What Phase 4 became

The self-service model **absorbs Phase 4**: the provisioner *is* the fleet
tooling. `deploy-all`/`fleet-check`/`platformVersion`/`import-catalog` re-home
as control-plane features over the `clients` registry rather than scripts the
operator runs by hand. Phase 5 (enforced stock) is unchanged — still deferred,
client-demand-driven.

## Build order

1. **Provisioner core** — per-client `firebase.json` generation, brand
   scaffold-from-template, project/resource provisioning, deploy runner,
   IAM/AR hygiene, seeds. (Delivers Phase 4's value inside the real shape.)
2. **Control-plane frontend** — marketing + signup + dashboard.
3. **Trial lifecycle** — registry states, sweeper, notification mails.
4. **Billing** — Stripe checkout for setup + annual.
5. **Conversion flows** — domain wizard, ownership transfer, data export.
6. **`features.ordering` flag + `allergens[]`** — unlocks the catalog mode and
   the restaurant preset (small, additive — same pattern as Phases 1–3).

Open questions: which templates launch (weighed-goods + fixed-price first —
the two flag combos that already exist), trial length (14 days?), quota
headroom to request, whether the control plane itself lives in the same repo
(likely yes — `apps/ops/` sibling to `apps/web/`).
