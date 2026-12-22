export type PromoKind = 'percent' | 'fixed' | 'free_delivery';

export interface Promo {
  id: string;
  code: string;
  kind: PromoKind;
  /** percent → 0-100; fixed → EUR amount; free_delivery → ignored. */
  value: number;
  minOrderValue: number;
  maxUses?: number;
  usedCount: number;
  /** ISO window; both optional. */
  validFrom?: string;
  validUntil?: string;
  active: boolean;
  createdAt: string;
}

export interface LoyaltyRules {
  /** Points earned per €1 of actual delivered total. */
  earnPerEuro: number;
  /** EUR value of 1 point when redeeming. */
  pointValueEur: number;
  /** Min points required to redeem. */
  minRedeemPoints: number;
  enabled: boolean;
}

export interface ShopSettings {
  id: 'shop';
  shopName: string;
  phone: string;
  email: string;
  minOrderValue: number;
  orderCutoffHour: number;
  currency: 'EUR';
  showBgnDual: boolean;
  phoneVerificationRequired: boolean;
  estimatedToleranceNote: string;
  /**
   * false = fixed-price catalog: no weigh-in pipeline — `delivered` auto-fills
   * totals from estimates. Server-side twin of brand.features.variableWeight
   * (functions can't read brand.json). Absent = true.
   */
  variableWeight?: boolean;
  /**
   * false = catalog-only brand (menus/brochures): `placeOrder` rejects all
   * orders server-side. Server-side twin of brand.features.ordering
   * (functions can't read brand.json). Absent = true. NOTE: settings docs are
   * global on a shared project — on a multi-brand project the twin applies to
   * every brand; fine while all brands on the DB take orders.
   */
  orderingEnabled?: boolean;
  /** Trader identification shown on /terms and in the footer (EU e-commerce). */
  legal?: {
    companyName?: string;
    eik?: string;
    vatNo?: string;
    address?: string;
  };
  updatedAt: string;
}
