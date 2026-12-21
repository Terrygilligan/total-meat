export const ALL_PERMISSIONS = [
  'orders.view',
  'orders.weigh',
  'orders.advance',
  'orders.cancel',
  'products.manage',
  'zones.manage',
  'slots.manage',
  'customers.view',
  'customers.manage',
  'promos.manage',
  'jobs.manage',
  'staff.manage',
  'templates.manage',
  'settings.manage',
  'audit.view',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

/** Owner implicitly holds every permission. */
export const OWNER_PERMISSION = 'owner';

export interface StaffMember {
  uid: string;
  displayName: string;
  email: string;
  /** 'owner' grants every permission implicitly. */
  permissions: (Permission | typeof OWNER_PERMISSION)[];
  /** Stores (pickupPoint doc ids) this member manages; empty/absent = global. */
  storeIds?: string[];
  active: boolean;
  createdAt: string;
  createdBy?: string;
}

export interface Address {
  label?: string;
  recipientName: string;
  phone: string;
  street: string;
  locality: string;
  postalCode?: string;
  notes?: string;
}

export interface UserProfile {
  uid: string;
  email?: string;
  displayName: string;
  phone: string;
  phoneVerified: boolean;
  addresses: Address[];
  loyaltyPoints: number;
  createdAt: string;
  lastOrderAt?: string;
}
