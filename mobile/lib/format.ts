export function money(value: number) {
  const formatted = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `$ -${formatted}` : `$ ${formatted}`;
}

export function day(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const dateNumber = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${dateNumber}`;
}

export function currentMonth() {
  const now = new Date();
  return {
    from: day(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: day(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}

export function recentRange() {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - 6);
  return { from: day(from), to: day(to) };
}

export function todayRange() {
  const today = day(new Date());
  return { from: today, to: today };
}

export function previousRange(from: string, to: string) {
  const start = parseIso(from);
  const end = parseIso(to);
  const length = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
  const previousEnd = new Date(start);
  previousEnd.setDate(previousEnd.getDate() - 1);
  const previousStart = new Date(previousEnd);
  previousStart.setDate(previousStart.getDate() - (length - 1));
  return { from: day(previousStart), to: day(previousEnd) };
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function shortDay(value: string | null | undefined) {
  if (!value) return "";
  const [year, month, date] = value.slice(0, 10).split("-");
  const name = months[Number(month) - 1];
  if (!year || !name || !date) return value;
  return `${date} ${name}`;
}

function parseIso(value: string) {
  const [year, month, date] = value.split("-").map(Number);
  if (!year || !month || !date) return new Date();
  return new Date(year, month - 1, date);
}

export function prettyDay(value: string | null | undefined) {
  if (!value) return "";
  const [year, month, date] = value.slice(0, 10).split("-");
  if (!year || !month || !date) return value;
  return `${date}/${month}/${year}`;
}
