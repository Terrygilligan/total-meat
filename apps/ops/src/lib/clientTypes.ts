// Mirror of ops/functions/src/lib/registry.ts ClientDoc — the ops functions
// codebase compiles standalone (NodeNext), so the shape is duplicated here.
// Keep both sides in sync when the schema changes.
import type { Timestamp } from 'firebase/firestore';

export type ClientStatus =
  | 'provisioning' // machine is running; provisioningStep shows where
  | 'trial'        // live, trialEndsAt set
  | 'live'         // legacy (pre-2026-12-23) runner success status — treated as trial
  | 'active'       // paid/converted
  | 'suspended'    // hosting off; suspendReason says which way out
  | 'archived'     // project deleted, export kept on control-plane storage
  | 'deleted'      // record scrubbed (T+37)
  | 'failed';      // runner wedged — operator flips back to 'provisioning'

export type SuspendReason = 'trial_expired' | 'billing_trip';

export interface ClientEvent {
  at: string;
  type: string;
  detail?: string;
}

export interface ClientDoc {
  slug: string;
  projectId: string;
  displayName: string;
  ownerUid: string;
  ownerEmail: string;
  presetId: string;
  spec?: {
    brandJson?: Record<string, unknown>;
    settings?: Record<string, unknown>;
    themeCss?: string;
    seed?: Record<string, unknown>;
  };
  design?: {
    kind: 'preset' | 'generate';
    prompt?: string;
    stitchScreen?: string;
    decision?: 'ship' | 'regenerate' | 'preset';
    attempt?: number;
  };
  status: ClientStatus;
  suspendReason?: SuspendReason;
  provisioningStep: string;
  lastError: string | null;
  failedStep?: string;
  leaseExpiresAt?: Timestamp;
  liveAt?: string;
  trialEndsAt?: Timestamp;
  siteUrl?: string;
  exportAt?: string;
  ctx?: {
    ownerSetupUrl?: string;
    ownerUid?: string;
    exportRequested?: boolean;
    platformVersion?: string;
    webConfig?: Record<string, unknown>;
    [k: string]: unknown;
  };
  events?: ClientEvent[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

// ——— generateSiteDraft response (mirrors ops/functions draftSchema) ———
export interface SiteDraft {
  suggestedPresetId: string;
  displayName: string;
  tagline: { bg: string; en: string };
  themeVars: Record<string, string>;
  products: {
    name: { bg: string; en: string };
    description: { bg: string; en: string };
    pricePerUnit: number;
    unit: 'kg' | 'piece';
    allergens: string[];
  }[];
}

export interface StartProvisioningInput {
  displayName: string;
  slug?: string;
  presetId: string;
  brandJson?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  themeCss?: string;
  seed?: Record<string, unknown>;
  turnstileToken: string;
  design?: { kind: 'preset' | 'generate'; prompt?: string };
}
