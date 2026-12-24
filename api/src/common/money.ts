export function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export function iso(value: Date | string) {
  return value instanceof Date ? value.toISOString() : value;
}

export function asDay(value: string | Date | null | undefined) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}
