# Self-service onboarding spec — the control plane

Status: **spec → partially built** (2026-12-22; ops console + callables
shipped 2026-12-23 — `apps/ops` live at https://platform-ops.web.app,
`generateSiteDraft` deployed but blocked on Vertex GenAI provisioning;
see `docs/handover/OPS-FRONTEND.md` status banner). Extends `WHITELABEL.md` — the commercial model is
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
| Trades / services (plumber, electrician, AC tech, salon) | `ordering: true`, `variableWeight: true`, `perishableGoods: false` — or `ordering: false` + request intake for callback-only | services as catalog items (estimates), zones as coverage areas, slots as appointments |

**Trades mapping — the ordering pipeline IS the tradesperson flow.** Slot
booking = appointment windows, delivery zones = coverage areas, COD = pay on
completion, and `variableWeight` is literally "estimate → job done → final
invoice" (the same weigh-in screen becomes the job-completion invoice). i18n
does the rest ("Поръчка" → "Резервация", "Доставка" → "Посещение"). Three
intake variants, all inside existing machinery:

- **Callback / quote request** (cheapest): `ordering: false`, catalog lists
  services, intake is a public form → `serviceRequests` collection reusing the
  `jobApplications` shape (unauthenticated callable → admin review → retention
  purge). Small additive feature, not new architecture.
- **Booking**: pick a service + slot → one order, COD semantics already fit.
  Calendar UI exists — VetCarePro's `VetCalendar` (vetcarepros.com) is the
  slot-grid pattern to port for dental/salon/fitness/trades presets. Treat
  it as a shared module (per the write-once-deploy-many rule), not a
  per-preset rebuild — the slots/`generateSlots` backend is already there.
- **Booking-only mode** (later): checkout-lite — single service + slot in one
  step, skipping the cart. UX variant inside the same pipeline.

**Restaurant wedge:** EU FIC 1169/2011 requires allergen disclosure on menus —
an `allergens[]` field on products (enum → localized chips, same machinery as
`bestFor`) turns the menu template into a *legally compliant* menu, which most
BG restaurants don't have today.

**Seasonal menus** = seasonal categories: `Category.active` already exists in
the schema but is latent — the storefront never queries categories and the
admin can't toggle it. A small patch (honor `active` when listing products +
a toggle in ProductsAdmin) gives "Лятно меню / Зимно меню" as one switch;
category filter pills on the catalog page (per the Stitch mockup) are the
natural menu-mode companion. Date-windowed auto-flip stays deferred.

`features.ordering` + `allergens[]` — **shipped 2026-12-22** (build step 1):
catalog-only mode removes ordering routes/nav and rejects `placeOrder`
server-side via the `orderingEnabled` settings twin; the 14-allergen enum
lands chips on ProductPage + checkboxes in ProductsAdmin.

## Preset authoring — Stitch (Google Labs) at authoring time, never runtime

The `@google/stitch` CLI + SDK (auth: `STITCH_API_KEY`, `AQ…` format — not an
OAuth code) generates UI screens from prompts → HTML + screenshots. It feeds
two artifacts, both committed after a one-time generation:

- **Preset mockups** — `preview/<vertical>/` stakeholder pages and template-
  gallery images for the sales site. Verified 2026-12-22: a Bulgarian
  restaurant-menu landing (Градска Къща) generated in ~4 min — hero, category
  filter pills, dish grid with allergen chips.
- **Theme direction** — `variants("explore color schemes")` → distilled into
  `theme.css` tokens + `brand.json fonts`. We take the palette/type, not the
  markup: Stitch makes designs, the platform renders sites from our React
  components — its HTML never ships as a brand.

Rule: Stitch is an **authoring-time tool** (Labs product — rate limits, could
change/disappear). It is never called during provisioning; a preset's
generated artifacts are committed, so a preset lives forever with zero Stitch
dependency.

CLI recipe (per preset): `stitch create project` (once) →
`stitch create message --project <id> --wait --content "<prompt>"` →
`stitch download screen <screen-id> --project <id>` → distill + commit.
Artifacts live in `presets/<slug>/` (`mockup.html` + `mockup.png` — see
`presets/README.md`); four presets generated 2026-12-22: restaurant-menu,
trades-service, retail-bee, collectibles (Stitch project
`15946607357404941192`).

### Signup UX — the cafeteria wall, plus a live-generation path

The gallery (`presets/` rendered as cards) IS the signup template picker —
"this style", never "this exact page". Pick → signup form (business name +
contact, which populate `brand.json` + `settings/shop.legal` directly) →
options (mode, locale, slug) → provisioned silo → client lands in their own
`/admin` (the shop admin IS the client panel; the ops dashboard only adds
billing/status).

**Live-generation path** (the differentiator, alongside presets): "describe
your business → we design your site's look." Stitch generation (~4 min,
measured) is *shorter* than silo provisioning (~10-15 min) — run both in
parallel so the custom theme costs zero extra wall-clock:

```
describe business ─┬→ Gemini draft (content+config)      ~3s
                   ├→ Stitch theme generation            ~4min
                   └→ review: draft config + mockup ─────┐
                                                         ↓ on Approve ONLY
                    silo provisioning (project→deploy→seed) ~10-15min
```

**Provision AFTER approve** (2026-12-23): provisioning is *not* parallel
to generation — kicking off a GCP project for every window-shopper would
churn abandoned projects and burn project-creation quota. Gemini+Stitch
produce the reviewable mockup; the silo is created only once the owner
approves. Total wall-clock from signup ≈ 4min + 15min ≈ 20min.

Two generation engines, two different jobs (decided 2026-12-23):

- **Stitch = the look.** `designTheme.namedColors` + fonts →
  `theme-draft.css`/`brand.json` via the auto-distiller. ~4 min, parallel
  to provisioning, zero extra wall-clock.
- **Gemini structured output = the content** (the part Stitch can't write):
  `generateSiteDraft` ops callable — business description → constrained
  JSON `{presetId, palette, heroCopy{bg,en}, products[4-6]}` validated by
  Zod + `check-seed-i18n` before it becomes the silo's `brand.json`/seed.
  Flash-Lite pinned via `defineString('DRAFT_MODEL')` — ~€0.003/draft, ~3s.
  Vertex AI on `platform-ops-tm` (ops SA, no key to manage), europe-west3
  residency (10% regional surcharge — negligible at signup volume).

Guardrails:

- **Approve step is mandatory** — covers BOTH engines' output;
  unreviewed generative content never ships to a live brand.
- **No legal fields** — AI drafts description/hero/catalog only;
  `settings/shop.legal` trader details stay manual.
- **Retry + fallback**: Stitch 503s (observed on parallel calls) → backoff,
  else "pick a preset instead" — generation never blocks provisioning.
- **Draft-only schema** — object/array/string/number/boolean/enum +
  server-side revalidation; the model proposes, Zod disposes.
- **Premium tier, not dependency**: presets always work without Stitch; the
  marketplace pitch "describe your shop, designed site in 15 min" is the
  upsell.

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
  platformVersion, domain, billing refs, trialEndsAt, plus the provisioning
  checkpoint fields below.
- **Provisioner**: control-plane callables + runner that drive the GCP/Firebase
  APIs (same REST path used to provision total-meat by hand):
  GCP project create → `projects.addFirebase` → Firestore `europe-west3`
  (**first** — pins location) → Blaze link on OUR billing → secrets + env →
  hosting site → functions+hosting deploy → seed template catalog +
  `settings/shop` (incl. the `variableWeight` twin) → owner staff account →
  `authorizedDomains` → IAM `allUsers` fix → `functions:artifacts:setpolicy`.

**Provisioning is a checkpointed state machine, not a script.** Each step
writes `provisioningStep` + clears `lastError` in `clients/{id}` under a lease
(`leaseExpiresAt`); a retry resumes at the last successful step. GCP/IAM
propagation races are guaranteed over a ~10 min run — steps poll-until-ready
rather than assume (Firestore ready before deploy, service active before IAM
patch, hosting site visible before release). Without this, retrying a failed
provision produces half-baked silos.

## Automatable vs guided

| Step | Status |
|---|---|
| Project + Firestore + Blaze + hosting + secrets + deploy + seed + auth config | Fully automatable via REST APIs already proven on this machine |
| Trial expiry sweep (warn → suspend → export → delete) | Automatable — scheduled function on the control plane |
| Payments (setup + annual) | Automatable — **Paddle** checkout (decided 2026-12-23: merchant-of-record, handles VAT; not Stripe/myPOS) |
| Trial sender email | Automatable — shared platform sender domain via Brevo |
| Client data export | Automatable — `backup-firestore` dump → download (the `archived` artifact); CSV formatter = addon |
| Custom domain | **Guided at conversion, not trial** — registration is manual (client's name), Cloudflare DNS records are API-automatable once the zone exists |
| Project ownership transfer | Semi-manual — add client IAM owner + billing transfer, or export-and-hand-over |

## Constraints (the hard truths)

1. **Trial silos are ours, not theirs.** Self-service means projects live under
   our GCP account + our Blaze billing. At conversion the honest default is
   **"your data + IAM access, our infra bill"** — the care fee includes running
   on our card under fair-use, client gets owner IAM + guaranteed export.
   Billing-link transfer to the client's own card is a guided option only if
   they insist; export + clean handover is always the fallback (cross-org
   billing transfers are notorious for IAM snags — don't promise it untested).
2. **Project quota + 30-day soft-delete.** Accounts start ~5–30 projects;
   trials churn them and dead projects count against quota for 30 days. File
   quota increases *before* launch; the sweeper must actually delete.
3. **Billing risk — bounded by a real circuit breaker, not just alerts.**
   Budget alerts are notifications; the breaker is a billing-budget → Pub/Sub →
   control-plane hook calling `projects.disableBillingInfo` on the offending
   silo (Blaze dies instantly; static hosting keeps serving, the backend
   doesn't). Two edges, both handled: (a) it's a **hammer, not a pause** — a
   trip mid-provision is caught by the state machine (`lastError`, stays in
   `provisioning`, no half-advance to `trial`); (b) **re-arm is manual-only** —
   the breaker never auto-relinks billing (a runaway can't loop), every trip
   appends a `billingTrip` event to `clients/{id}.events[]` and pages the
   operator, who relinks via `updateBillingInfo` after review. The SA needs
   `billing.resourceAssociations.*` (or Billing Admin on our account) — proven
   in prerequisites. Plus: low `maxInstances` on trial projects (the fair-use
   mechanism), and a registry-enforced **cap on concurrent live trials** sized
   to quota headroom — no cap, no launch. Shared-pool multi-tenant trials were
   considered and rejected: they need true brand-scoping in the platform (the
   exact debt GV carries) and demo something that isn't the delivered product.
4. **Deploy is async.** ~31 functions ≈ 5–10 min per silo — the UX is a
   progress page + "your shop is ready" email, not instant.

## Trial lifecycle

`provisioning → trial → active` — or `trial → suspended` (hosting off at T-0)
→ `archived` (project deleted at T+7) → `deleted` (gone at T+37).

**`suspended` carries a `suspendReason`, because the two ways in aren't the
same way out:** `trial_expired` (terminal — the sweeper's archive path;
re-entry only via payment, which is `active` on the same or a re-provisioned
silo) vs `billing_trip` (breaker fired — re-entry is operator review → relink
billing → back to `trial`/`active`; not the sweeper's business). A trip during
`provisioning` never enters `suspended` at all — it stays put with
`lastError: billing_trip`. Every transition + breaker event appends to
`clients/{id}.events[]` — the audit trail a false positive needs for a clean
un-stranding.

Ordering matters: **the export runs before suspension** (T-1, alongside the
final warning email carrying a download link) and writes to **control-plane
storage**, never a bucket in the dying silo — the control-plane service
account already holds cross-project rights from provisioning. Retention-lock
the archive bucket or version it (optional hardening; the export must outlive
the project either way). Sweeper: warn at T-3 and T-1, export+suspend at T-0.

## What Phase 4 became

The self-service model **absorbs Phase 4**: the provisioner *is* the fleet
tooling. `deploy-all`/`fleet-check`/`platformVersion`/`import-catalog` re-home
as control-plane features over the `clients` registry rather than scripts the
operator runs by hand. Phase 5 (enforced stock) is unchanged — still deferred,
client-demand-driven.

## Build order

**v0 target — working self-service in ~2 weeks** (decided 2026-12-22): a real
visitor lands → preset or describe-business → signup → live custom-styled
silo on a 14-day trial in ~15 min. **Signup is guest-until-verified**
(decided 2026-12-23): visitors can pick a template and fill the form
unauthenticated — nothing persists and nothing provisions until they
authenticate + verify email. **Turnstile** (Cloudflare) gates the
provision trigger server-side — bot protection without reCAPTCHA's
privacy/consent baggage. Deliberately excluded from v0: Paddle checkout
(goes in at trial-end conversion; the trial itself stays free), custom
domains (`<slug>.web.app` only), the
billing-breaker chain (v0 substitutes low `maxInstances` + concurrent-trial
cap ~5 + manual cost-watch — it's a scale safeguard, not a launch gate),
ownership transfer. **Critical external dependency: file the GCP
project-quota increase immediately** — days-to-weeks of Google latency,
needed before marketing widely, not before the flow works. Week 1 =
provisioner core (end-to-end throwaway silo proof) + auto-distiller; week 2
= ops frontend + parallel Stitch path + first real signup.

0. **Prerequisites (before anything customer-facing):** file the GCP project-
   quota increase; prove billing-account linking + `disableBillingInfo` +
   relink (`updateBillingInfo`) in a throwaway staging silo, with the exact IAM
   the SA needs (`billing.resourceAssociations.*` or Billing Admin); verify
   the budget→Pub/Sub→breaker chain end-to-end, including a deliberate trip.
1. **`features.ordering` + `allergens[]`** — ✅ shipped 2026-12-22; unlocks
   catalog mode + the restaurant wedge.
2. **Provisioner core** — per-client `firebase.json` generation, brand
   scaffold-from-template, checkpointed state machine, project/resource
   provisioning, deploy runner, IAM/AR hygiene, seeds. (Delivers Phase 4's
   value inside the real shape.)
3. **Registry + trial lifecycle** — `clients/{id}` schema, ops callables
   (`startProvisioning` gated by Turnstile siteverify + verified-email
   check), sweeper, notification mails, export pipeline to control-plane
   storage. (Ordered before the frontend per operator decision 2026-12-23 —
   a real signup can drive the pipeline the day the frontend lands.)
4. **Control-plane frontend** (`apps/ops/` sibling to `apps/web/` — shares
   `packages/shared` types, `LocalizedText`, presets; deploy IAM/triggers stay
   strictly separate) — marketing + signup + dashboard.
5. **Billing** — Paddle checkout for setup + annual (merchant-of-record).
6. **Conversion flows** — domain wizard, IAM handover (billing transfer only
   after it's proven), data export.

**Decided:** 14-day trial; cafeteria ships **all 7 presets** (restaurant,
trades, retail-bee, collectibles, bakery, beauty-salon, farm-produce —
mockups committed under `presets/`); launch templates = weighed-goods +
fixed-price (the flag combos that already exist), restaurant next via
`allergens[]`, trades/services after that (booking mode needs only a
`serviceRequests` intake; callback-only needs none); brochure skipped
until a prospect asks;
repo layout = `apps/ops/` sibling; ownership = export+handover default,
billing transfer optional-guided.
