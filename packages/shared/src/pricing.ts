import type { OrderItem, OrderTotals } from './types/orders.js';
import type { Product, ProductVariant } from './types/catalog.js';

export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Line estimate for a kg-priced product at order time; variant overrides price + name snapshot. */
export function estimateLine(
  product: Product,
  requestedQty: number,
  variant?: ProductVariant,
): OrderItem {
  const qty = product.unit === 'kg' ? requestedQty : Math.round(requestedQty);
  const price = variant?.pricePerUnit ?? product.pricePerUnit;
  return {
    productId: product.id,
    productName: pickName(product.name),
    ...(variant ? { variantId: variant.id, variantName: pickName(variant.name) } : {}),
    unit: product.unit,
    requestedQty: qty,
    pricePerUnit: price,
    lineEstimate: round2(qty * price),
  };
}

/** Recompute a line once actual weight/count is known. */
export function weighLine(item: OrderItem, actualQty: number): OrderItem {
  return {
    ...item,
    actualQty: round3(actualQty),
    lineActual: round2(actualQty * item.pricePerUnit),
  };
}

export const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export function estimateTotals(
  items: OrderItem[],
  deliveryFee: number,
  discount = 0,
  loyaltyRedeemed = 0,
): OrderTotals {
  const subtotalEstimate = round2(items.reduce((s, i) => s + i.lineEstimate, 0));
  return {
    subtotalEstimate,
    deliveryFee: round2(deliveryFee),
    discount: round2(discount),
    loyaltyRedeemed: round2(loyaltyRedeemed),
    totalEstimate: round2(subtotalEstimate + deliveryFee - discount - loyaltyRedeemed),
  };
}

export function actualizeTotals(totals: OrderTotals, items: OrderItem[]): OrderTotals {
  const subtotalActual = round2(
    items.reduce((s, i) => s + (i.lineActual ?? i.lineEstimate), 0),
  );
  return {
    ...totals,
    subtotalActual,
    totalActual: round2(
      subtotalActual + totals.deliveryFee - totals.discount - totals.loyaltyRedeemed,
    ),
  };
}

/** Clamp a customer-entered kg request into the product's allowed range/step. */
export function normalizeRequestedQty(product: Product, qty: number): number {
  const step = product.stepKg && product.stepKg > 0 ? product.stepKg : 0.1;
  let q = Math.round(qty / step) * step;
  q = Math.max(q, product.minOrderKg ?? 0);
  if (product.maxOrderKg) q = Math.min(q, product.maxOrderKg);
  return round3(q);
}

function pickName(name: { bg: string; en?: string; [k: string]: string | undefined }): string {
  return name.bg || name.en || Object.values(name).find(Boolean) || '';
}
