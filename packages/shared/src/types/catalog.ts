export type SellUnit = 'kg' | 'piece';

/** Use-case tags shown as localized chips on the product page. */
export const BEST_FOR_TAGS = [
  'grill',
  'roast',
  'slow_cook',
  'stew',
  'soup',
  'frying',
  'curing',
  'mince',
] as const;
export type BestForTag = (typeof BEST_FOR_TAGS)[number];

/**
 * The 14 allergens EU FIC 1169/2011 requires menus/food sellers to disclose.
 * Shown as localized chips on the product page; on a menu template this field
 * is the legal-compliance wedge.
 */
export const ALLERGENS = [
  'gluten',
  'crustaceans',
  'eggs',
  'fish',
  'peanuts',
  'soy',
  'milk',
  'nuts',
  'celery',
  'mustard',
  'sesame',
  'sulphites',
  'lupin',
  'molluscs',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export interface LocalizedText {
  bg: string;
  en?: string;
  [locale: string]: string | undefined;
}

export interface Category {
  id: string;
  name: LocalizedText;
  slug: string;
  imageUrl?: string;
  sortOrder: number;
  active: boolean;
}

/**
 * Flat variant row — one shape serves every vertical (shoe size, hive frame
 * count, bucket liters, stamp grade). `id` is generated at save time (never
 * the array index) so admin reordering/editing stays order-history-safe.
 */
export interface ProductVariant {
  id: string;
  name: LocalizedText;
  sku?: string;
  /** Overrides product.pricePerUnit when set. */
  pricePerUnit?: number;
  /** Absent = untracked (display-only availability, like stockStatus). */
  stockQty?: number;
  available: boolean;
}

export interface Product {
  id: string;
  categoryId: string;
  name: LocalizedText;
  description?: LocalizedText;
  /** EUR price per kg (or per piece when unit === 'piece'). */
  pricePerUnit: number;
  unit: SellUnit;
  /** Typical pack weight used for customer estimates, kg (variableWeight brands). */
  avgPackKg?: number;
  /** Smallest increment a customer can order, kg (kg unit only). */
  stepKg?: number;
  minOrderKg?: number;
  maxOrderKg?: number;
  /** Purchasable options; when present the customer must pick one. */
  variants?: ProductVariant[];
  imageUrls: string[];
  available: boolean;
  stockStatus: 'in_stock' | 'low' | 'cut_to_order' | 'out';
  tags: string[];
  sortOrder: number;
  /** Rich product-page details (all optional — shown only when present). */
  origin?: LocalizedText;
  storageLife?: LocalizedText;
  cookingTips?: LocalizedText;
  bestFor?: BestForTag[];
  /** EU FIC 1169/2011 allergen disclosure — menu/food templates. */
  allergens?: Allergen[];
  createdAt: string;
  updatedAt: string;
}
