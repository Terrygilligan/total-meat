import { z } from 'zod';
import { ALL_PERMISSIONS } from '../types/users.js';
import { BEST_FOR_TAGS } from '../types/catalog.js';

const localized = z.record(z.string(), z.string()).refine((v) => !!v.bg, {
  message: 'bg name is required',
});

const address = z.object({
  label: z.string().max(40).optional(),
  recipientName: z.string().min(2).max(80),
  phone: z.string().min(6).max(20),
  street: z.string().min(3).max(200),
  locality: z.string().min(2).max(80),
  postalCode: z.string().max(10).optional(),
  notes: z.string().max(300).optional(),
});

export const placeOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        requestedQty: z.number().positive().max(500),
      }),
    )
    .min(1)
    .max(50),
  zoneId: z.string().min(1),
  slotId: z.string().min(1),
  address,
  customerName: z.string().min(2).max(80),
  phone: z.string().min(6).max(20),
  promoCode: z.string().max(40).optional(),
  redeemPoints: z.number().int().min(0).optional(),
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export const recordWeightsSchema = z.object({
  orderId: z.string().min(1),
  weights: z
    .array(
      z.object({
        productId: z.string().min(1),
        actualQty: z.number().positive().max(500),
      }),
    )
    .min(1),
});

export const advanceStatusSchema = z.object({
  orderId: z.string().min(1),
  to: z.enum([
    'confirmed',
    'weighing',
    'packed',
    'out_for_delivery',
    'delivered',
    'cancelled',
    'failed_delivery',
  ]),
  note: z.string().max(300).optional(),
});

export const productSchema = z.object({
  categoryId: z.string().min(1),
  name: localized,
  description: localized.optional(),
  pricePerUnit: z.number().positive().max(10000),
  unit: z.enum(['kg', 'piece']),
  avgPackKg: z.number().positive().max(500),
  stepKg: z.number().positive().max(50),
  minOrderKg: z.number().positive().max(500),
  maxOrderKg: z.number().positive().max(1000).optional(),
  imageUrls: z.array(z.string().url()).max(10).default([]),
  available: z.boolean(),
  stockStatus: z.enum(['in_stock', 'low', 'cut_to_order', 'out']),
  tags: z.array(z.string().max(40)).max(20).default([]),
  sortOrder: z.number().int().min(0).max(10000).default(0),
  origin: localized.optional(),
  storageLife: localized.optional(),
  cookingTips: localized.optional(),
  bestFor: z.array(z.enum(BEST_FOR_TAGS)).max(12).default([]),
});

export const categorySchema = z.object({
  name: localized,
  slug: z.string().min(2).max(60).regex(/^[a-z0-9-]+$/),
  imageUrl: z.string().url().optional(),
  sortOrder: z.number().int().min(0).default(0),
  active: z.boolean().default(true),
});

export const zoneSchema = z.object({
  name: z.string().min(2).max(80),
  localities: z.array(z.string().min(1).max(80)).min(1),
  postalCodes: z.array(z.string().max(10)).optional(),
  deliveryFee: z.number().min(0).max(1000),
  minOrderValue: z.number().min(0).max(10000),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).default([]),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});

export const slotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  windowLabel: z.string().min(3).max(40),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  zoneIds: z.array(z.string().min(1)).min(1),
  capacity: z.number().int().min(1).max(1000),
  cutoffAt: z.string().min(10),
  active: z.boolean().default(true),
});

export const promoSchema = z.object({
  code: z.string().min(3).max(40).regex(/^[A-Z0-9-]+$/i),
  kind: z.enum(['percent', 'fixed', 'free_delivery']),
  value: z.number().min(0).max(10000),
  minOrderValue: z.number().min(0).max(10000).default(0),
  maxUses: z.number().int().min(1).optional(),
  validFrom: z.string().optional(),
  validUntil: z.string().optional(),
  active: z.boolean().default(true),
});

export const applyPromoSchema = z.object({
  code: z.string().min(3).max(40),
  subtotal: z.number().min(0),
});

export const setPermissionsSchema = z.object({
  uid: z.string().min(1),
  permissions: z.array(z.enum(ALL_PERMISSIONS)),
  active: z.boolean().default(true),
});

export const orderOnBehalfSchema = placeOrderSchema.extend({
  customerUid: z.string().optional(),
});

export const checkZoneSchema = z.object({
  locality: z.string().min(2).max(80),
  postalCode: z.string().max(10).optional(),
});

export const profileSchema = z.object({
  displayName: z.string().min(2).max(80),
  phone: z.string().min(6).max(20),
  addresses: z.array(address).max(10).default([]),
});
