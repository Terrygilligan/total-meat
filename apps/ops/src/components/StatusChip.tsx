import type { ClientStatus } from '../lib/clientTypes';

const LABELS: Record<ClientStatus, string> = {
  provisioning: 'Building',
  trial: 'Live — trial',
  live: 'Live — trial',
  active: 'Live — active',
  suspended: 'Suspended',
  archived: 'Archived',
  deleted: 'Deleted',
  failed: 'Build failed',
};

export function StatusChip({ status }: { status: ClientStatus }) {
  return <span className={`chip chip-${status}`}>{LABELS[status] ?? status}</span>;
}
