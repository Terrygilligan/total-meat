# Locked data model — named DB, all collections at root

Canonical source of truth = `packages/shared/src/types/`. Change here = update types first, then functions, then rules, then UI.

## Collections

- `products/{id}` — name/desc LocalizedText (`{bg, en?}`), categoryId, pricePerUnit (EUR), unit `kg|piece`, avgPackKg?, stepKg?, minOrderKg?, maxOrderKg? (weight fields optional — only meaningful under `variableWeight`), imageUrls[] (`catalog/products/` in Storage), available, stockStatus, tags[], sortOrder, origin?, storageLife?, cookingTips? (all LocalizedText, optional), bestFor?[] (enum `grill|roast|slow_cook|stew|soup|frying|curing|mince` → localized chips), allergens?[] (EU FIC 1169/2011 14-allergen enum → warn-tinted chips; menu/restaurant compliance), variants?[{id, name LocalizedText, sku?, pricePerUnit? (falls back to product price), stockQty? (display-only for now), available}] (flat list, stable ids — covers sizes/weights/grades for non-food brands), createdAt/updatedAt
- `categories/{id}` — name LocalizedText, slug, imageUrl?, sortOrder, active
- `deliveryZones/{id}` — name, localities[] (Bulgarian names, case-folded match), postalCodes[]?, deliveryFee, minOrderValue, daysOfWeek[] (empty=all), pickupPointId? (fulfilling store — franchise ownership; absent = unowned), active, sortOrder
- `deliverySlots/{id}` — date `YYYY-MM-DD`, windowLabel, startTime/endTime `HH:MM`, zoneIds[] (empty=all zones), pickupPointIds[] (empty=not for pickup), capacity, booked, cutoffAt ISO, active
- `pickupPoints/{id}` — name LocalizedText, address LocalizedText, locality, lat/lng (map pin), workingHours?, phone?, active, sortOrder
- `orders/{id}` — orderNumber (int, from `settings/counters`), customer{uid?, displayName, phone, phoneVerified}, items[{productId, productName, variantId?/variantName? (chosen variant + resolved-name snapshot, rename-safe), unit, requestedQty, actualQty?, pricePerUnit (snapshot — variant's override if set), lineEstimate, lineActual?, note? (per-line cut instructions)}], status, paymentMethod `cod`, delivery{type `delivery|pickup`, zoneId?/zoneName? (delivery only), pickupPoint? (snapshot for pickup), slotId, slotLabel, slotDate, address? (required for delivery, omitted for pickup)}, totals{subtotalEstimate, subtotalActual?, deliveryFee, discount, loyaltyRedeemed, totalEstimate, totalActual?}, promoCode?, storeId? (fulfilling store, stamped at placeOrder: pickup → chosen pickupPoint, delivery → zone.pickupPointId; absent = unowned), locale `bg|en` (captured at checkout, drives notification language), placedBy `customer|staff`, placedAt, updatedAt, timeline[{status, at, by, note?}]
- `users/{uid}` — displayName, phone, phoneVerified, email?, addresses[], loyaltyPoints, fcmTokens[]? (push registration), createdAt
- `staff/{uid}` — displayName, email, permissions (`(Permission|'owner')[]`), storeIds? (pickupPoint doc ids the member manages; empty/absent = global staff — scoped members see/act on only their stores' orders AND may only hold `orders.*` / `jobs.*` permissions — enforced in `requirePerm`), active, createdAt, createdBy
- `promos/{id}` — code (uppercase), kind `percent|fixed|free_delivery`, value, minOrderValue, maxUses?, usedCount, validFrom/Until?, active, createdAt
- `loyaltyRules/main` — earnPerEuro, pointValueEur, minRedeemPoints, enabled
- `settings/shop` — shopName, phone, email, minOrderValue, orderCutoffHour, currency `EUR`, showBgnDual, phoneVerificationRequired, estimatedToleranceNote, variableWeight? (settings twin of the brand flag — drives `advanceStatus` auto-totals + weighs-in gating; absent = true), orderingEnabled? (settings twin of `features.ordering` — false makes `placeOrder` reject all orders; catalog-only brands; absent = true), legal?{companyName, eik (ЕИК), vatNo?, address} (trader identification for /terms + invoices), updatedAt
- `settings/counters` — orderNumber (int)
- `emailTemplates/{statusKey}` — `order_<status>`: subject, bodyHtml?, bodyText? — each flat string (legacy) or `{bg, en}` (picked by `order.locale` in `onOrderWritten`), updatedAt
- `auditLog/{id}` — actorUid, action, target, detail{}, at (serverTimestamp)
- `mail/{id}` — queued emails (Trigger Email extension shape: `to`, `message{subject,text,html?}`); `expiresAt?` ISO — purged by `dailySlotRollover` past that date (job-notification mail carries applicant PII → same 6-month retention as applications)
- `jobs/{id}` — title/location/pay LocalizedText (`pay` required — EU Pay Transparency Directive), schedule?/description? LocalizedText, storeId? (absent = company-wide; scoped staff may only post to their own stores), contactEmail? (notification override, defaults to `settings/shop.email`), active (public reads = active only), sortOrder, createdAt/createdBy/updatedAt
- `jobApplications/{id}` — jobId, jobTitle (snapshot — posting may be deleted), storeId? (copied from the job — drives scoped reads), name, phone, message?, status `new|reviewed|rejected|hired`, createdAt, deleteAfter (createdAt + ~6 months — Bulgaria PDPA Art. 25k; purged by `dailySlotRollover`). Submitted via the public `applyForJob` callable; applicants aren't auth accounts — manual erasure = `updateJobApplication {delete: true}`. `job.application` audit entries carry ids only, never applicant PII (the log must not outlive the purge).

## Account erasure (GDPR Art. 17)

`deleteAccount` callable — self-service (empty `uid`) or staff with
`customers.manage` passing `{ uid }` for off-app requests. Refuses active
`staff/{uid}` accounts; blocked while any non-terminal order exists. Order of
operations: disable the Auth user first (blocks new orders mid-flight) →
Firestore writes → `admin.auth().deleteUser` last.

- Hard-deleted: `users/{uid}` (recursiveDelete — no subcollections today, but
  future-proof), Firebase Auth record, `mail/` docs whose `to` matches the
  account email (queried as both string and `array-contains` — Trigger-Email
  shape allows `string | string[]`).
- Orders are **decoupled, never cascade-deleted** — they are the COD tax
  record. `delivered` orders keep their billing snapshot (name/phone/address)
  with `customer.uid` → `null`; `cancelled`/`failed_delivery` orders are
  anonymized (`displayName` → `'Erased customer'`, `phone` → `''`,
  `delivery.address` removed).
- Every run writes an `account.erasure` `auditLog` entry: actor, target,
  `requestedBy: self|staff`, counts (`ordersRetained`/`ordersAnonymized`/
  `mailPurged`), retention basis. No PII — uid only.
- Guests have no uid to key on — their erasure is a manual runbook step
  (DEPLOY.md).

## Order lifecycle

`placed → confirmed → weighing → packed → out_for_delivery → delivered` with `cancelled`/`failed_delivery` branches plus terminal `returned` off `delivered` (`ORDER_STATUS_FLOW` in shared/types/orders.ts). Weights recorded via `recordWeights` during confirmed/weighing/packed; `totalActual` required before `delivered`. Slot `booked` incremented on placement, released by `onOrderWritten` trigger on cancel.

When `variableWeight` is off (brand flag + `settings/shop.variableWeight` twin): `confirmed → packed` skips `weighing` (the status is rejected), `recordWeights`/`actualQty` are unused, and `advanceStatus` to `delivered` auto-fills `actualQty = requestedQty` per line + `subtotalActual`/`totalActual = estimate` — no weigh-in step needed for fixed-price brands.

## Storage paths

- `catalog/**` — product images, public read, staff-write (products.manage via storage rules)
- `brand/**` — brand assets, public read, server-write only

## Permissions (staff docs)

`orders.view`, `orders.weigh`, `orders.advance`, `orders.cancel`, `products.manage`, `zones.manage`, `slots.manage`, `customers.view`, `customers.manage`, `promos.manage`, `jobs.manage`, `staff.manage`, `templates.manage`, `settings.manage`, `audit.view`, plus implicit `owner` = all. Enforced in `functions/src/lib/guard.ts` + rules `hasPerm()`.
