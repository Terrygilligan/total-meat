// All callable + background functions — region pinned to europe-west3 (EU).
export {
  placeOrder,
  orderOnBehalf,
  advanceStatus,
  recordWeights,
  cancelOrder,
} from './callables/orders.js';
export {
  upsertProduct,
  deleteProduct,
  upsertCategory,
  deleteCategory,
} from './callables/catalog.js';
export {
  checkZone,
  listSlots,
  upsertZone,
  upsertSlot,
  deleteSlot,
  generateSlots,
  upsertPickupPoint,
  deletePickupPoint,
} from './callables/delivery.js';
export {
  setStaffPermissions,
  upsertProfile,
  markPhoneVerified,
  saveFcmToken,
} from './callables/staff.js';
export { deleteAccount } from './callables/account.js';
export {
  upsertJob,
  deleteJob,
  applyForJob,
  updateJobApplication,
} from './callables/jobs.js';
export {
  applyPromo,
  upsertPromo,
  deletePromo,
  updateLoyaltyRules,
  adjustLoyalty,
} from './callables/promos.js';
export { updateSettings, upsertEmailTemplate } from './callables/settings.js';
export { onOrderWritten, dailySlotRollover } from './triggers/orderEvents.js';
export { sendMail } from './triggers/mailSender.js';
