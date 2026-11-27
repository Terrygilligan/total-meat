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

export interface Product {
  id: string;
  categoryId: string;
  name: LocalizedText;
  description?: LocalizedText;
  /** EUR price per kg (or per piece when unit === 'piece'). */
  pricePerUnit: number;
  unit: SellUnit;
  /** Typical pack weight used for customer estimates, kg. */
  avgPackKg: number;
  /** Smallest increment a customer can order, kg (kg unit only). */
  stepKg: number;
  minOrderKg: number;
  maxOrderKg?: number;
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
  createdAt: string;
  updatedAt: string;
}
