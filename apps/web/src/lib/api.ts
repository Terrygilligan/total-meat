import { httpsCallable, type HttpsCallableResult } from 'firebase/functions';
import { getFunctionsInstance } from './firebase';
import type { PlaceOrderInput } from '@shared/validation/schemas';
import type { OrderStatus } from '@shared/types/orders';

const call =
  <Req, Res>(name: string) =>
  async (req: Req): Promise<HttpsCallableResult<Res>> =>
    httpsCallable<Req, Res>(await getFunctionsInstance(), name)(req);

export const api = {
  placeOrder: call<PlaceOrderInput, { orderId: string; orderNumber: number; totalEstimate: number }>(
    'placeOrder',
  ),
  orderOnBehalf: call<PlaceOrderInput & { customerUid?: string }, { orderId: string; orderNumber: number }>(
    'orderOnBehalf',
  ),
  advanceStatus: call<{ orderId: string; to: OrderStatus; note?: string }, { ok: true }>(
    'advanceStatus',
  ),
  recordWeights: call<
    { orderId: string; weights: { productId: string; variantId?: string; actualQty: number }[] },
    { ok: true }
  >('recordWeights'),
  cancelOrder: call<{ orderId: string; note?: string }, { ok: true }>('cancelOrder'),

  checkZone: call<{ locality: string; postalCode?: string }, { served: boolean; zone: unknown }>(
    'checkZone',
  ),
  listSlots: call<{ zoneId?: string; pickupPointId?: string }, { slots: unknown[] }>('listSlots'),
  upsertPickupPoint: call<Record<string, unknown>, { id: string }>('upsertPickupPoint'),
  deletePickupPoint: call<{ id: string }, { ok: true }>('deletePickupPoint'),
  upsertZone: call<Record<string, unknown>, { id: string }>('upsertZone'),
  upsertSlot: call<Record<string, unknown>, { id: string }>('upsertSlot'),
  deleteSlot: call<{ id: string }, { ok: true }>('deleteSlot'),
  generateSlots: call<
    { days: number; windows: { label: string; start: string; end: string }[]; zoneIds: string[]; capacity: number; cutoffHour: number },
    { created: number }
  >('generateSlots'),

  upsertProduct: call<Record<string, unknown>, { id: string }>('upsertProduct'),
  deleteProduct: call<{ id: string }, { ok: true }>('deleteProduct'),
  upsertCategory: call<Record<string, unknown>, { id: string }>('upsertCategory'),
  deleteCategory: call<{ id: string }, { ok: true }>('deleteCategory'),

  applyPromo: call<{ code: string; subtotal: number }, { valid: boolean; kind?: string; discount?: number }>(
    'applyPromo',
  ),
  upsertPromo: call<Record<string, unknown>, { id: string }>('upsertPromo'),
  deletePromo: call<{ id: string }, { ok: true }>('deletePromo'),
  updateLoyaltyRules: call<Record<string, unknown>, { ok: true }>('updateLoyaltyRules'),
  adjustLoyalty: call<{ targetUid: string; delta: number; reason: string }, { ok: true }>(
    'adjustLoyalty',
  ),

  setStaffPermissions: call<
    { uid: string; permissions: string[]; active: boolean; storeIds?: string[] },
    { ok: true }
  >('setStaffPermissions'),
  upsertProfile: call<Record<string, unknown>, { ok: true }>('upsertProfile'),
  deleteAccount: call<{ uid?: string }, { ok: true }>('deleteAccount'),
  markPhoneVerified: call<Record<string, never>, { ok: true }>('markPhoneVerified'),
  saveFcmToken: call<{ token: string }, { ok: true }>('saveFcmToken'),

  updateSettings: call<Record<string, unknown>, { ok: true }>('updateSettings'),
  upsertEmailTemplate: call<Record<string, unknown>, { ok: true }>('upsertEmailTemplate'),

  upsertJob: call<Record<string, unknown>, { id: string }>('upsertJob'),
  deleteJob: call<{ id: string }, { ok: true }>('deleteJob'),
  applyForJob: call<
    { jobId: string; name: string; phone: string; message?: string; locale?: string },
    { ok: true }
  >('applyForJob'),
  updateJobApplication: call<
    { id: string; status?: string; delete?: boolean },
    { ok: true }
  >('updateJobApplication'),
};
