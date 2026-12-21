export type JobApplicationStatus = 'new' | 'reviewed' | 'rejected' | 'hired';

export interface JobOpening {
  id: string;
  title: Record<string, string>;
  location: Record<string, string>;
  /** Required by the EU Pay Transparency Directive — shown on the posting. */
  pay: Record<string, string>;
  schedule?: Record<string, string>;
  description?: Record<string, string>;
  /** Owning store (pickupPoint id); absent = company-wide posting. */
  storeId?: string;
  contactEmail?: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
}

export interface JobApplication {
  id: string;
  jobId: string;
  /** Snapshot of the role title at apply time (posting may be deleted). */
  jobTitle: string;
  /** Copied from the job — drives store-scoped staff reads. */
  storeId?: string;
  name: string;
  phone: string;
  message?: string;
  /** UI locale at apply time — for future localized notifications. */
  locale?: string;
  status: JobApplicationStatus;
  createdAt: string;
  /** Bulgaria PDPA Art. 25k — purged by dailySlotRollover past this date. */
  deleteAfter: string;
}
