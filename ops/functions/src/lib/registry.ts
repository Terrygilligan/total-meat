// clients/{id} registry — the control plane's source of truth for every silo.
// Schema mirrors scripts/provisioner/machine.mjs FirestoreStore writes.
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';

export type ClientStatus =
  | 'provisioning' // machine is running; provisioningStep shows where
  | 'trial'        // live, trialEndsAt set
  | 'live'         // legacy value (pre-2026-12-23 runner wrote this) — treated as trial
  | 'active'       // paid/converted
  | 'suspended'    // hosting off; suspendReason says which way out
  | 'archived'     // project deleted, export kept on control-plane storage
  | 'deleted'      // record scrubbed (T+37)
  | 'failed';      // runner wedged — a human flips back to 'provisioning' to retry

export type SuspendReason = 'trial_expired' | 'billing_trip';

export interface ClientEvent {
  at: string; // ISO
  type: string; // 'provision.start' | 'provision.step' | 'trial.warn' | …
  detail?: string;
}

export interface ClientDoc {
  slug: string;
  projectId: string;
  displayName: string;
  ownerUid: string;
  ownerEmail: string;
  presetId: string;
  spec?: { brandJson?: Record<string, unknown>; settings?: Record<string, unknown> };
  design?: {
    kind: 'preset' | 'generate';
    stitchScreen?: string;
    decision?: 'ship' | 'regenerate' | 'preset';
    attempt?: number;
  };
  status: ClientStatus;
  suspendReason?: SuspendReason;
  provisioningStep: string;
  lastError: string | null;
  leaseExpiresAt?: Timestamp;
  liveAt?: string; // ISO — when the runner finished provisioning
  trialEndsAt?: Timestamp;
  siteUrl?: string;
  exportAt?: string; // latest control-plane export object path
  ctx?: Record<string, unknown>; // provisioner snapshot
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export const clientsCol = () => getFirestore().collection('clients');

export async function getClient(id: string): Promise<{ id: string; data: ClientDoc } | null> {
  const snap = await clientsCol().doc(id).get();
  return snap.exists ? { id, data: snap.data() as ClientDoc } : null;
}

export async function transition(
  id: string,
  patch: Partial<ClientDoc>,
  event: ClientEvent,
): Promise<void> {
  await clientsCol()
    .doc(id)
    .update({
      ...patch,
      updatedAt: FieldValue.serverTimestamp(),
      events: FieldValue.arrayUnion(event as unknown as Record<string, unknown>),
    });
}

export async function countActive(): Promise<number> {
  const snap = await clientsCol()
    .where('status', 'in', ['provisioning', 'trial', 'live', 'active'])
    .get();
  return snap.size;
}
