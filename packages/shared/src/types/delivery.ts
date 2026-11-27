export interface DeliveryZone {
  id: string;
  name: string;
  /** Localities/villages served, e.g. ['Павликени', 'Бяла', ...] or postcodes. */
  localities: string[];
  postalCodes?: string[];
  deliveryFee: number;
  minOrderValue: number;
  /** Days of week served, 0=Sun..6=Sat. Empty = all days. */
  daysOfWeek: number[];
  active: boolean;
  sortOrder: number;
}

export interface DeliverySlot {
  id: string;
  /** ISO date, e.g. '2026-12-01'. */
  date: string;
  /** Human label per locale shown in picker, e.g. '10:00–14:00'. */
  windowLabel: string;
  /** Sortable start time 'HH:MM'. */
  startTime: string;
  endTime: string;
  zoneIds: string[];
  capacity: number;
  booked: number;
  /** Orders must be placed before this ISO datetime to take this slot. */
  cutoffAt: string;
  active: boolean;
}
