const BGN_RATE = 1.95583;

export function eur(n: number | undefined | null): string {
  return `€${(n ?? 0).toFixed(2)}`;
}

export function eurWithBgn(n: number | undefined | null, showDual: boolean): string {
  const e = eur(n);
  return showDual ? `${e} / ${((n ?? 0) * BGN_RATE).toFixed(2)} лв` : e;
}

export function kg(n: number | undefined | null): string {
  return `${(n ?? 0).toFixed(n != null && n < 1 ? 2 : 1)} кг`;
}

export function fmtDate(iso: string | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('bg-BG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
