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
  updatedAt: string;
}
