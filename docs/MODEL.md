# Locked data model — named DB, all collections at root

Canonical source of truth = `packages/shared/src/types/`. Change here = update types first, then functions, then rules, then UI.

## Collections

- `products/{id}` — name/desc LocalizedText (`{bg, en?}`), categoryId, pricePerUnit (EUR), unit `kg|piece`, avgPackKg, stepKg, minOrderKg, maxOrderKg?, imageUrls[] (`catalog/products/` in Storage), available, stockStatus, tags[], sortOrder, origin?, storageLife?, cookingTips? (all LocalizedText, optional), bestFor?[] (enum `grill|roast|slow_cook|stew|soup|frying|curing|mince` → localized chips), createdAt/updatedAt
- `categories/{id}` — name LocalizedText, slug, imageUrl?, sortOrder, active
- `deliveryZones/{id}` — name, localities[] (Bulgarian names, case-folded match), postalCodes[]?, deliveryFee, minOrderValue, daysOfWeek[] (empty=all), active, sortOrder
- `deliverySlots/{id}` — date `YYYY-MM-DD`, windowLabel, startTime/endTime `HH:MM`, zoneIds[] (empty=all zones), capacity, booked, cutoffAt ISO, active
- `orders/{id}` — orderNumber (int, from `settings/counters`), customer{uid?, displayName, phone, phoneVerified}, items[{productId, productName, unit, requestedQty, actualQty?, pricePerUnit (snapshot), lineEstimate, lineActual?}], status, paymentMethod `cod`, delivery{zoneId, zoneName, slotId, slotLabel, slotDate, address}, totals{subtotalEstimate, subtotalActual?, deliveryFee, discount, loyaltyRedeemed, totalEstimate, totalActual?}, promoCode?, placedBy `customer|staff`, placedAt, updatedAt, timeline[{status, at, by, note?}]
- `users/{uid}` — displayName, phone, phoneVerified, email?, addresses[], loyaltyPoints, createdAt
- `staff/{uid}` — displayName, email, permissions (`(Permission|'owner')[]`), active, createdAt, createdBy
- `promos/{id}` — code (uppercase), kind `percent|fixed|free_delivery`, value, minOrderValue, maxUses?, usedCount, validFrom/Until?, active, createdAt
- `loyaltyRules/main` — earnPerEuro, pointValueEur, minRedeemPoints, enabled
- `settings/shop` — shopName, phone, email, minOrderValue, orderCutoffHour, currency `EUR`, showBgnDual, phoneVerificationRequired, estimatedToleranceNote, updatedAt
- `settings/counters` — orderNumber (int)
- `emailTemplates/{statusKey}` — `order_<status>`: subject, bodyHtml?, bodyText?, updatedAt
- `auditLog/{id}` — actorUid, action, target, detail{}, at (serverTimestamp)
- `mail/{id}` — queued emails (Trigger Email extension shape: `to`, `message{subject,text,html?}`)

## Order lifecycle

`placed → confirmed → weighing → packed → out_for_delivery → delivered` with `cancelled`/`failed_delivery` branches (`ORDER_STATUS_FLOW` in shared/types/orders.ts). Weights recorded via `recordWeights` during confirmed/weighing/packed; `totalActual` required before `delivered`. Slot `booked` incremented on placement, released by `onOrderWritten` trigger on cancel.

## Storage paths

- `catalog/**` — product images, public read, staff-write (products.manage via storage rules)
- `brand/**` — brand assets, public read, server-write only

## Permissions (staff docs)

`orders.view`, `orders.weigh`, `orders.advance`, `orders.cancel`, `products.manage`, `zones.manage`, `slots.manage`, `customers.view`, `customers.manage`, `promos.manage`, `staff.manage`, `templates.manage`, `settings.manage`, `audit.view`, plus implicit `owner` = all. Enforced in `functions/src/lib/guard.ts` + rules `hasPerm()`.
