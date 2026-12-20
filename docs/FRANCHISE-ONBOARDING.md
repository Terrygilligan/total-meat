# Franchise onboarding runbook

How to bring a new store (franchise) online: create the store, wire zones to it,
and grant its staff scoped access. Everything below is done by an **owner** from
the admin UI — no console work needed once the first `staff/{uid}` doc exists.

## Access tiers (existing — no super_admin level needed)

| Tier | How set | Scope |
|---|---|---|
| **owner** (`permissions:['owner']`) | Firestore console only — the callable cannot grant or edit it | Everything, always global |
| **Global staff** | StaffAdmin, `storeIds` empty/absent | Any granted permissions, across all stores |
| **Store-scoped staff** | StaffAdmin, `storeIds` = one or more pickup-point ids | Orders belonging to their stores only |

`owner` is intentionally unreachable from `setStaffPermissions` — the input
schema only accepts `ALL_PERMISSIONS` (which excludes `owner`), and the callable
refuses to modify owner docs. Platform super-admin stays a manual operation.

## Onboarding a new franchise (owner, ~5 min)

1. **Create the store** — Admin → Delivery → pickup points → add (name, address,
   locality, hours). This creates the `pickupPoints/{id}` doc = the store.
2. **Link zones to the store** — same page: each zone row has a *store* select;
   set the fulfilling store. Zone form also has a "Fulfilling store" field for
   new zones. Delivery orders in that zone now stamp `storeId` at checkout.
   - Leave a zone unassigned if it's served centrally.
   - Pickup orders stamp `storeId` automatically from the chosen pickup point.
3. **Generate delivery slots** — Admin → Delivery → generate. Slots carry
   `zoneIds`/`pickupPointIds`; include the store's zones so capacity is tracked.
4. **Create the franchise manager's staff doc** — have them sign in to the
   storefront once (Google), then Admin → Staff → New → paste their uid:
   - permissions: `orders.view`, `orders.weigh`, `orders.advance`,
     `orders.cancel` (subset as needed)
   - stores: tick the new store
   - active: on
5. **Hand over** — they sign in → Admin panel shows only their store's orders,
   weigh-in and manifest.

New hires at the same store: repeat step 4 (owner or a global staff member does
it today — store managers cannot create staff, see warning below).

## Safe permission sets

Only **order** data is store-scoped today. For a store-scoped member use:

- `orders.view` — see their stores' orders (list + detail)
- `orders.weigh` — record actual weights (WeighIn)
- `orders.advance` — move orders through the pipeline
- `orders.cancel` — cancel their stores' orders

Do **not** grant these to store-scoped staff — they are global in effect:

- `staff.manage` — could edit ANY staff doc, including clearing their own
  `storeIds` → instant global access.
- `zones.manage` — could reassign any zone to any store, or create stores.
- `slots.manage`, `products.manage`, `promos.manage`, `customers.*`,
  `templates.manage`, `settings.manage`, `audit.view` — those collections are
  shared/global; scoping is not enforced.

Enforced server-side: `requirePerm` (`functions/src/lib/guard.ts`) denies any
non-`orders.*` permission to callers whose staff doc has non-empty `storeIds` —
granting `staff.manage` to a scoped member does not work even by mistake.

## If franchisees must manage their own staff later

That requires a **scoped `staff.manage`** feature, not a new tier:

- `setStaffPermissions` must verify the caller's `storeIds`: scoped callers may
  only create/edit staff whose `storeIds ⊆ caller.storeIds` and non-empty.
- Restrict grantable permissions for scoped callers to `orders.*` only.
- Same treatment needed for `zones.manage`/`slots.manage` if store managers
  should edit their own zones/slots.

Until that lands, staff onboarding is an owner/global-staff action.

## Gotchas

- **Old orders are invisible to scoped staff** — orders placed before the
  franchise deploy have no `storeId`. By design only new orders appear.
- **Scoped staff list queries need a `storeId` where-clause** — Firestore denies
  unscoped list queries for them (rules use `staffData()`). The admin UI already
  queries this way; any new staff-facing order list must too.
- **Shared catalog** — all stores sell the same products/promos (single DB, no
  brand scoping). Per-store catalogs are a separate feature.
