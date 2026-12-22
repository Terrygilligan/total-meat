import { z } from 'zod';
import { ALL_PERMISSIONS } from '../types/users.js';
import { ALLERGENS, BEST_FOR_TAGS } from '../types/catalog.js';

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

const placeOrderBase = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        /** Required when the product defines variants. */
        variantId: z.string().min(1).max(64).optional(),
        requestedQty: z.number().positive().max(500),
        /** Customer prep/cut instructions per line. */
        note: z.string().max(300).optional(),
      }),
    )
    .min(1)
    .max(50),
  /** 'delivery' = home delivery (zone + address required); 'pickup' = click & collect. */
  method: z.enum(['delivery', 'pickup']).default('delivery'),
  zoneId: z.string().min(1).optional(),
  pickupPointId: z.string().min(1).optional(),
  slotId: z.string().min(1),
  address: address.optional(),
  customerName: z.string().min(2).max(80),
  phone: z.string().min(6).max(20),
  /** UI locale for emails/status messages (e.g. 'bg', 'en'). */
  locale: z.string().max(10).optional(),
  promoCode: z.string().max(40).optional(),
  redeemPoints: z.number().int().min(0).optional(),
});

const refineFulfillment = (
  v: { method: 'delivery' | 'pickup'; zoneId?: string; pickupPointId?: string; address?: unknown },
  ctx: z.RefinementCtx,
) => {
  if (v.method === 'delivery') {
    if (!v.zoneId) ctx.addIssue({ code: 'custom', path: ['zoneId'], message: 'zone required for delivery' });
    if (!v.address) ctx.addIssue({ code: 'custom', path: ['address'], message: 'address required for delivery' });
  } else if (!v.pickupPointId) {
    ctx.addIssue({ code: 'custom', path: ['pickupPointId'], message: 'pickup point required for pickup' });
  }
};

export const placeOrderSchema = placeOrderBase.superRefine(refineFulfillment);

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export const recordWeightsSchema = z.object({
  orderId: z.string().min(1),
  weights: z
    .array(
      z.object({
        productId: z.string().min(1),
        /** Disambiguates lines sharing a productId across variants. */
        variantId: z.string().min(1).max(64).optional(),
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
    'returned',
  ]),
  note: z.string().max(300).optional(),
});

export const variantSchema = z.object({
  id: z.string().min(1).max(64),
  name: localized,
  sku: z.string().max(60).optional(),
  /** Overrides product pricePerUnit when set. */
  pricePerUnit: z.number().positive().max(10000).optional(),
  /** Absent = untracked. */
  stockQty: z.number().int().min(0).max(100000).optional(),
  available: z.boolean().default(true),
});

export const productSchema = z.object({
  categoryId: z.string().min(1),
  name: localized,
  description: localized.optional(),
  pricePerUnit: z.number().positive().max(10000),
  unit: z.enum(['kg', 'piece']),
  /** Weight fields are estimation-only — optional for fixed-price brands. */
  avgPackKg: z.number().positive().max(500).optional(),
  stepKg: z.number().positive().max(50).optional(),
  minOrderKg: z.number().positive().max(500).optional(),
  maxOrderKg: z.number().positive().max(1000).optional(),
  variants: z.array(variantSchema).max(100).optional(),
  imageUrls: z.array(z.string().url()).max(10).default([]),
  available: z.boolean(),
  stockStatus: z.enum(['in_stock', 'low', 'cut_to_order', 'out']),
  tags: z.array(z.string().max(40)).max(20).default([]),
  sortOrder: z.number().int().min(0).max(10000).default(0),
  origin: localized.optional(),
  storageLife: localized.optional(),
  cookingTips: localized.optional(),
  bestFor: z.array(z.enum(BEST_FOR_TAGS)).max(12).default([]),
  allergens: z.array(z.enum(ALLERGENS)).max(14).default([]),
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
  /** Fulfilling store; null clears an existing link. */
  pickupPointId: z.string().min(1).max(64).nullish(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});

export const slotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  windowLabel: z.string().min(3).max(40),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  zoneIds: z.array(z.string().min(1)).default([]),
  /** Pickup points this slot serves; combined with zoneIds the slot may serve both. */
  pickupPointIds: z.array(z.string().min(1)).optional(),
  capacity: z.number().int().min(1).max(1000),
  cutoffAt: z.string().min(10),
  active: z.boolean().default(true),
});

export const pickupPointSchema = z.object({
  name: localized,
  address: z.string().min(3).max(200),
  locality: z.string().min(2).max(80),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  hours: localized.optional(),
  phone: z.string().min(6).max(20).optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).default(0),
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
  /** Stores this member manages (franchise scoping); empty array = global. */
  storeIds: z.array(z.string().min(1).max(64)).max(30).optional(),
  active: z.boolean().default(true),
});

export const orderOnBehalfSchema = placeOrderBase
  .extend({
    customerUid: z.string().optional(),
  })
  .superRefine(refineFulfillment);

export const checkZoneSchema = z.object({
  locality: z.string().min(2).max(80),
  postalCode: z.string().max(10).optional(),
});

export const profileSchema = z.object({
  displayName: z.string().min(2).max(80),
  phone: z.union([z.literal(''), z.string().min(6).max(20)]),
  addresses: z.array(address).max(10).default([]),
});

/** GDPR Art. 17 erasure. `uid` targets another account (staff with customers.manage). */
export const deleteAccountSchema = z.object({
  uid: z.string().min(1).optional(),
});

export const jobSchema = z.object({
  title: localized,
  location: localized,
  /** Required — EU Pay Transparency Directive 2023/970. */
  pay: localized,
  schedule: localized.optional(),
  description: localized.optional(),
  /** Owning store; null clears. Absent = company-wide (global staff only). */
  storeId: z.string().min(1).max(64).nullish(),
  contactEmail: z.string().email().optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});

/** Public (unauthenticated) endpoint — strict trim/length guards. */
export const jobApplicationSchema = z.object({
  jobId: z.string().min(1).max(64),
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(6).max(20),
  message: z.string().trim().max(1000).optional(),
  locale: z.string().max(10).optional(),
});

export const updateJobApplicationSchema = z
  .object({
    id: z.string().min(1).max(64),
    status: z.enum(['new', 'reviewed', 'rejected', 'hired']).optional(),
    delete: z.boolean().optional(),
  })
  .refine((v) => v.status !== undefined || v.delete === true, {
    message: 'status or delete required',
  });
