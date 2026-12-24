export function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export function iso(value: Date | string) {
  return value instanceof Date ? value.toISOString() : value;
}

/** The shops are in Ethiopia, three hours ahead of UTC all year. A sale at 1 in the morning belongs to that day. */
const SHOP_OFFSET_MS = 3 * 3_600_000;

/** The calendar day of a moment, as the shop sees it. A value that is already a day stays as it is. */
export function dayOf(value: Date | string) {
  if (typeof value === 'string' && value.length <= 10) return value;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? String(value).slice(0, 10) : new Date(time + SHOP_OFFSET_MS).toISOString().slice(0, 10);
}

export function asDay(value: string | Date | null | undefined) {
  if (!value) return null;
  return dayOf(value);
}
