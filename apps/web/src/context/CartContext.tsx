import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Product, ProductVariant } from '@shared/index';
import { round2 } from '@shared/pricing';

export const lineKey = (productId: string, variantId?: string) =>
  variantId ? `${productId}:${variantId}` : productId;

export interface CartLine {
  /** productId (variant-less) or productId:variantId — unique line identity. */
  key: string;
  productId: string;
  variantId?: string;
  name: string;
  variantName?: string;
  unit: 'kg' | 'piece';
  qty: number;
  pricePerUnit: number;
  stepKg?: number;
  minOrderKg?: number;
  imageUrl?: string;
  /** Customer prep/cut instructions for this line. */
  note?: string;
}

interface CartState {
  lines: CartLine[];
  add: (product: Product, qty: number, variant?: ProductVariant, variantName?: string) => void;
  setQty: (key: string, qty: number) => void;
  setNote: (key: string, note: string) => void;
  remove: (key: string) => void;
  clear: () => void;
  subtotal: number;
  count: number;
}

const Ctx = createContext<CartState | null>(null);
const KEY = 'tm-cart-v1';

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(() => {
    try {
      // Legacy lines predate `key` — derive it from productId.
      return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartLine[]).map((l) => ({
        ...l,
        key: l.key ?? l.productId,
      }));
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(lines));
  }, [lines]);

  const value = useMemo<CartState>(
    () => ({
      lines,
      add: (product, qty, variant, variantName) =>
        setLines((ls) => {
          const key = lineKey(product.id, variant?.id);
          const existing = ls.find((l) => l.key === key);
          if (existing) {
            return ls.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l));
          }
          return [
            ...ls,
            {
              key,
              productId: product.id,
              ...(variant ? { variantId: variant.id, variantName } : {}),
              name: product.name.bg ?? product.name.en ?? '',
              unit: product.unit,
              qty,
              pricePerUnit: variant?.pricePerUnit ?? product.pricePerUnit,
              stepKg: product.stepKg,
              minOrderKg: product.minOrderKg,
              imageUrl: product.imageUrls[0],
            },
          ];
        }),
      setQty: (key, qty) =>
        setLines((ls) => ls.map((l) => (l.key === key ? { ...l, qty } : l))),
      setNote: (key, note) =>
        setLines((ls) =>
          ls.map((l) => (l.key === key ? { ...l, note: note || undefined } : l)),
        ),
      remove: (key) => setLines((ls) => ls.filter((l) => l.key !== key)),
      clear: () => setLines([]),
      subtotal: round2(lines.reduce((s, l) => s + l.qty * l.pricePerUnit, 0)),
      count: lines.length,
    }),
    [lines],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useCart outside provider');
  return ctx;
}
