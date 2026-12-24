import { round2 } from '../common/money.js';

export const ATTENDANCE_STATUSES = ['present', 'absent', 'leave', 'half'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export function daysInMonth(month: string) {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  return new Date(Date.UTC(year, mon, 0)).getUTCDate();
}

/** Inclusive ISO dates. An inverted range is empty. */
export function eachDay(from: string, to: string) {
  if (from > to) return [];
  const days: string[] = [];
  const cursor = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  while (cursor.getTime() <= end.getTime() && days.length < 63) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/** A holiday is paid, so an absent or half-day mark on that date does not reduce pay. */
export function marksForPay(marks: { day: string; status: AttendanceStatus }[], holidays: ReadonlySet<string>) {
  return marks.filter((mark) => !holidays.has(mark.day)).map((mark) => mark.status);
}

/** On a holiday, absent and half day are treated as present. */
export function statusOnHoliday(status: AttendanceStatus, holiday: boolean): AttendanceStatus {
  if (holiday && (status === 'absent' || status === 'half')) return 'present';
  return status;
}

/**
 * Monthly salary. Days with no attendance mark stay paid.
 * Absent days, half days, and unpaid leave reduce pay. Paid leave does not.
 * Holiday dates are omitted by marksForPay before this runs.
 */
export function planPay(input: { month: string; salary: number; marks: AttendanceStatus[]; unpaidLeaveDays?: number }) {
  const days = daysInMonth(input.month);
  const salary = round2(Number(input.salary));
  const present = input.marks.filter((status) => status === 'present').length;
  const absent = input.marks.filter((status) => status === 'absent').length;
  const leave = input.marks.filter((status) => status === 'leave').length;
  const half = input.marks.filter((status) => status === 'half').length;
  const unpaidLeave = Math.min(leave, Math.max(0, input.unpaidLeaveDays ?? 0));
  const unpaid = round2(absent + half * 0.5 + unpaidLeave);
  const deduction = days > 0 ? round2((unpaid * salary) / days) : 0;
  const net = round2(Math.max(salary - deduction, 0));
  return { days, salary, present, absent, leave, half, unpaid, deduction, net };
}

/** Leave marks in the month that belong to an unpaid leave request. Holiday dates stay paid. */
export function unpaidLeaveDays(input: {
  month: string;
  marks: { day: string; status: AttendanceStatus }[];
  holidays: ReadonlySet<string>;
  ranges: { from: string; to: string }[];
}) {
  const start = `${input.month}-01`;
  const end = `${input.month}-${String(daysInMonth(input.month)).padStart(2, '0')}`;
  const leaveDays = new Set(
    input.marks
      .filter((mark) => mark.status === 'leave' && !input.holidays.has(mark.day) && mark.day >= start && mark.day <= end)
      .map((mark) => mark.day),
  );
  let count = 0;
  for (const range of input.ranges) {
    const from = range.from > start ? range.from : start;
    const to = range.to < end ? range.to : end;
    for (const day of eachDay(from, to)) {
      if (leaveDays.delete(day)) count += 1;
    }
  }
  return count;
}
