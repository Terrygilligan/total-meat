import type { Address } from './users.js';

export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'weighing'
  | 'packed'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'failed_delivery';

/** Forward-only progression; cancelled/failed are terminal branches. */
export const ORDER_STATUS_FLOW: Record<OrderStatus, OrderStatus[]> = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['weighing', 'cancelled'],
  weighing: ['packed', 'cancelled'],
  packed: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'failed_delivery'],
  delivered: [],
  cancelled: [],
  failed_delivery: ['out_for_delivery', 'cancelled'],
};

export type PaymentMethod = 'cod';

export interface OrderItem {
  productId: string;
  productName: string;
  unit: 'kg' | 'piece';
  /** kg ordered (or piece count when unit === 'piece'). */
  requestedQty: number;
  /** Final weighed kg (or delivered piece count) set at weigh-in. */
  actualQty?: number;
  /** Price snapshot at order time — never trust client prices. */
  pricePerUnit: number;
  lineEstimate: number;
  lineActual?: number;
}

export interface OrderTotals {
  subtotalEstimate: number;
  subtotalActual?: number;
  deliveryFee: number;
  discount: number;
  loyaltyRedeemed: number;
  totalEstimate: number;
  totalActual?: number;
}

export interface OrderCustomer {
  uid?: string | null;
  displayName: string;
  phone: string;
  phoneVerified: boolean;
}

export interface StatusEvent {
  status: OrderStatus;
  at: string;
  by: string;
  note?: string;
}

export interface Order {
  id: string;
  orderNumber: number;
  customer: OrderCustomer;
  items: OrderItem[];
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  delivery: {
    zoneId: string;
    zoneName: string;
    slotId: string;
    slotLabel: string;
    slotDate: string;
    address: Address;
  };
  totals: OrderTotals;
  promoCode?: string | null;
  placedBy: 'customer' | 'staff';
  placedAt: string;
  updatedAt: string;
  timeline: StatusEvent[];
}
