# White-label service spec — selling the platform to other businesses

Status: **Phases 1–3 shipped 2026-12-22** — product variants, `variableWeight`
+ `perishableGoods` flags, `/terms` + `settings.legal` trader fields,
`docs/legal/dpa-template.md`. Phases 4 (fleet tooling) and 5 (enforced stock)
remain roadmap. Read together with `MODEL.md` (data), `DECISIONS.md` (locked
choices), `DEPLOY.md` (provisioning runbook), and `FRANCHISE-ONBOARDING.md`
(multi-store analogue).

The platform's cost axiom — everything scales to zero — is the product. That makes a
commercial model possible that SaaS competitors can't honestly offer:

> **"Setup once, care yearly — your shop never goes dark."**
> The client pays a one-time setup fee plus a small annual care fee. Their storefront
> costs ~€0/month to run, forever, and never goes offline even if they stop paying.

Precedent on disk: `C:\old apps\webhosting` — an Oct-2025 Firebase Studio prototype of
this exact idea (plan + addons + Stripe checkout). Skeleton only (Stripe mocked, most
pages placeholders) and the wrong stack (Express + App Hosting bills while idle) — do
not reuse its code; reuse its *idea*. The per-prospect `preview/` demo site pattern in
THIS repo already covers the sales-funnel role its Builder/Templates pages were for.

## 1. Silo topology — one client, one island

Each client = their own Firebase project (the existing invariant). Automatically gives:

- **Firestore `(default)` DB** — orders/customers/staff fully isolated per client. The
  shared-DB caveat (total-meat + goliamo-vranovo) is a deliberate test-phase exception,
  not the client pattern.
- **Storage bucket** (`<project>.firebasestorage.app`) — their product images.
- **`brand.web.app` + `brand.firebaseapp.com`** — free forever fallback addresses.
  This is what makes "never goes dark" honest: the shop runs whether or not the client
  renews the annual care fee or their custom domain.
- **Own Blaze free tier per client** — ~2M function calls, 50k reads/day, 10 GB hosting
  *each*. The free model scales horizontally by construction; 30 clients ≈ same €0.

**Custom domain (registered in the CLIENT's name — zero lock-in):**

1. Client buys the domain on their own registrar account (their renewal, their asset).
2. DNS delegated to **Cloudflare** (free). One zone hosts every record type — `.bg`
   registrar panels are friction, so we never hand clients raw DNS chores.
3. Records we place:
   - Firebase `TXT` verification — must stay in DNS permanently (Firebase rechecks).
   - `A`/`CNAME` for hosting + apex↔www redirect.
   - Brevo `TXT` SPF + DKIM — authenticated `orders@their.domain` transactional mail.
   - Cloudflare `MX` Email Routing — `info@`/`orders@` forward to the client's existing
     Gmail = "free email addresses" at €0 marginal cost.
4. Firebase auto-provisions SSL (~24 h after verification).
5. **Code task:** add the domain to Auth `authorizedDomains` — Google sign-in breaks
   on the custom domain otherwise.

Fleet caveats: a Google account starts with ~5–30 projects — file free quota increases
as the fleet grows. Keep `scripts/check-run-iam.mjs`/`cost-check.mjs` pointed at every
client project (they take project-id args already).

## 2. Commercial packaging

| Line | Price | What's inside |
|---|---|---|
| **Setup** | one-time fee | scaffold + provisioning + deploy + theme/logo + catalog seed (first N items) + staff training + handover |
| **Annual care** | €60–100/yr | domain renewal (~€10 actual), 1–2 email aliases (Cloudflare Routing), "unlimited, fair use" customer DB, platform updates, backups, annual compliance review |
| **Addons** | per service | custom domain + DNS setup, branded email sender, premium theme/fonts, bulk catalog import, extra locales, data entry per N items, card payments (large, future) |

Honest framing rules:

- Call the annual fee **care**, never "hosting" — infra is free; the fee buys domain
  renewal, updates (Node runtimes/SDK bumps deprecate — un-deployed software rots),
  backups, and a defined support boundary.
- **"Unlimited, fair use" customer DB is an honest claim** — Firestore doesn't meter
  per user; 10k customers ≈ 20 MB. Fair-use clause covers viral traffic: usage past
  Google's free tier billed at cost or moved to a paid plan.
- **Non-renewal ≠ shutdown.** Shop stays live on `brand.web.app`; only updates,
  domain, and support stop. This kills the SaaS-hostage objection.
- **Card payments stay out of the base offer.** COD is the invariant; Stripe (works in
  BG) is a large future addon if a client asks.

Contracts: a DPA (Art. 28) + service agreement per client that bounds support —
platform bugs covered, "how do I change a price" is retainer territory. Project
ownership: we host on our billing and promise export+transfer on request, OR
client-owned project + our IAM for tech-capable clients.

**Sequencing (where to sell first):** adjacent weighed-goods food verticals —
fishmongers, delis, cheese, farmers-market produce — because variable-weight + COD +
local delivery is the platform's superpower and needs **zero new code**. Phases 1–3
below then open generic retail (shoes, hives, buckets, stamps/coins, collectibles).

## 3. Implementation phases

### Phase 1 — Generic product variants

One flat shape serves every vertical (shoe size, hive frame count, bucket liters,
stamp grade — labels like "42 / черно", "12 рамки", "20 L", "XF"):

```ts
interface ProductVariant {
  id: string;                    // stable id at save — never array index
  name: Record<string, string>;  // localized
  sku?: string;
  pricePerUnit?: number;         // overrides product.pricePerUnit
  stockQty?: number;             // absent = untracked (matches today)
  available: boolean;
}
// Product.variants?: ProductVariant[]  — absent = behaves exactly as today
```

- Order item gains `variantId?` + `variantName?` (resolved-locale snapshot, like
  `productName` — admin renames never corrupt history).
- `placeOrderCore`: `variants?.length` ⇒ `variantId` required, must exist && available;
  price = `variant.pricePerUnit ?? product.pricePerUnit`. `variantId` on a
  variant-less product ⇒ `invalid-argument`.
- Web: cart line key `productId:variantId`; picker only when `variants?.length`;
  `variantName` shown through checkout/order history; ProductsAdmin row editor
  (`crypto.randomUUID()` ids). i18n ×6. Rules unchanged.
- No full Shopify-style option matrix — flat rows match small-merchant reality.

### Phase 2 — `variableWeight` flag (fixed-price brands)

Meat-only machinery to switch off: `avgPackKg`/`stepKg`/`minOrderKg`,
`requestedQty→actualQty`, `recordWeights`, WeighIn page, `weighing` status, `totalActual`.

- `brand.json` `features.variableWeight` (default `true`) drives UI; `settings/shop.
  variableWeight` is the server-readable twin (functions can't see brand.json).
- `productSchema`: weight fields → `.optional()` (display-only — `lineEstimate` never
  used them); client validates them only when the flag is on.
- `advanceStatus` → `delivered` without `totalActual`: flag off ⇒ auto-fill
  `totalActual = totalEstimate`, `lineActual = lineEstimate`; flag on ⇒ today's
  hard requirement unchanged.
- Admin hides WeighIn nav + `weighing` status option when off.

### Phase 3 — Compliance layer (the non-food gap)

- `features.perishableGoods` (default `true`) — non-food brands get 14-day withdrawal
  text on checkout + terms + a `returned` order status; food keeps the perishable
  exemption (Art. 16 CRD).
- `/terms` page scaffold (trader identification, withdrawal/returns, delivery) —
  mirrors the `/privacy` pattern, footer-linked.
- `settings/shop.legal`: `companyName`, `eik`, `vatNo`, `address` → footer/terms/mail.
- `docs/legal/dpa-template.md` — Art. 28 DPA + subprocessor list (Google
  `europe-west3`, Brevo, Cloudflare-RUM-if-enabled).
- Onboarding notes: order emails are **not** НАП fiscal receipts (client fiscalizes);
  EU ODR platform retired 2025-07 — no ODR link required.

### Phase 4 — Fleet ops tooling (absorbed by self-service — see `SELF-SERVICE.md`)

Originally specced as manual operator scripts (`deploy-all.mjs`, `fleet-check.mjs`,
`platformVersion` stamp, `import-catalog.mjs`). With the self-service model
(2026-12-22), these re-home as control-plane features over a `clients` registry —
the provisioner IS the fleet tooling. If a high-touch client lands before the
control plane exists, build the provisioning script first and grow it into the
provisioner rather than writing throwaway scripts.

### Phase 5 — Enforced stock (deferred, optional)

v1 `stockQty` = display-only (merchant flips `available`, matching `stockStatus`
culture — and correct for unique collectibles: `stockQty: 1`, flip when sold). v2
later if a client wants hard inventory: decrement in `placeOrder`, restore on cancel.

## 4. Onboarding timeline (~2–3 days technical + client-content lag)

1. **Day 1 — scaffold + provision:** `node scripts/new-brand.mjs <id> "<Name>" <pid>`;
   Firebase project (`(default)` Firestore in `europe-west3` **first** — sets resource
   location; App Engine anchor for Scheduler; auth providers; placeholder secrets);
   brand.json + theme + self-hosted fonts + logo.
2. **Day 2 — deploy:** `npm run build` + `build-brand.mjs <id>`; `firebase deploy`;
   `check-run-iam.mjs --fix`; `functions:artifacts:setpolicy`; authorized domains
   (incl. custom domain once delegated).
3. **Day 3 — content + verify:** `seed.catalog.json` (flags + `legal` block + jobs);
   `seed-brand.mjs <id> --prod` + `create-owner-staff.mjs`; e2e against emulators;
   manual prod smoke (test order → cancel, mail, CSP, consent, `/jobs`, `/terms`);
   `cost-check.mjs <project>`.
4. **Legal (parallel):** DPA + service agreement signed; legal-entity fields collected;
   domain registered client-side; DNS → Cloudflare; Firebase TXT + Brevo SPF/DKIM
   verified; email aliases live.

## 5. Guardrails for future verticals

- **Verticals add flags, never forks.** A new vertical = a brand folder + flags +
  at most one new behavior flag. If a client's custom behavior lives only in their
  brand's code path, the fleet becomes un-updatable and the model dies.
- Per-vertical question checklist before saying yes: weighed or fixed-price?
  perishable or returnable? variants needed? card payments (addon) or COD? locales?
- Even esoteric asks map: rentals → booking-flavored slots; services → the jobs
  machinery already does intake; table service → a `features.tableService` path.
