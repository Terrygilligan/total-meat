import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Product } from '@shared/index';
import { round2 } from '@shared/pricing';

export interface CartLine {
  productId: string;
  name: string;
  unit: 'kg' | 'piece';
  qty: number;
  pricePerUnit: number;
  stepKg: number;
  minOrderKg: number;
  imageUrl?: string;
  /** Customer prep/cut instructions for this line. */
  note?: string;
}

interface CartState {
  lines: CartLine[];
  add: (product: Product, qty: number) => void;
  setQty: (productId: string, qty: number) => void;
  setNote: (productId: string, note: string) => void;
  remove: (productId: string) => void;
  clear: () => void;
  subtotal: number;
  count: number;
}

const Ctx = createContext<CartState | null>(null);
const KEY = 'tm-cart-v1';

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartLine[];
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
      add: (product, qty) =>
        setLines((ls) => {
          const existing = ls.find((l) => l.productId === product.id);
          if (existing) {
            return ls.map((l) =>
              l.productId === product.id ? { ...l, qty: l.qty + qty } : l,
            );
          }
          return [
            ...ls,
            {
              productId: product.id,
              name: product.name.bg ?? product.name.en ?? '',
              unit: product.unit,
              qty,
              pricePerUnit: product.pricePerUnit,
              stepKg: product.stepKg,
              minOrderKg: product.minOrderKg,
              imageUrl: product.imageUrls[0],
            },
          ];
        }),
      setQty: (productId, qty) =>
        setLines((ls) => ls.map((l) => (l.productId === productId ? { ...l, qty } : l))),
      setNote: (productId, note) =>
        setLines((ls) =>
          ls.map((l) => (l.productId === productId ? { ...l, note: note || undefined } : l)),
        ),
      remove: (productId) => setLines((ls) => ls.filter((l) => l.productId !== productId)),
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
