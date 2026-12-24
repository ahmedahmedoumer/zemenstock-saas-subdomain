import { BadRequestException } from '@nestjs/common';
import { round2 } from './money.js';

export function instantOnDay(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date();
  const time = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(time.getTime()) || time.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException('Date is not a valid date');
  }
  return time;
}

export function parseDay(value: string | null | undefined, label: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(`${label} is required`);
  }
  const time = new Date(`${value}T00:00:00.000Z`).getTime();
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(`${label} is not a valid date`);
  }
  return value;
}

export function eachDay(start: string, end: string) {
  const days: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) {
    return days;
  }
  const cursor = new Date(`${start}T00:00:00.000Z`);
  const last = new Date(`${end}T00:00:00.000Z`);
  while (cursor.getTime() <= last.getTime()) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export function inRange(isoValue: string, from: string, to: string) {
  const day = isoValue.slice(0, 10);
  return day >= from && day <= to;
}

export function allocateExpense(expense: {
  schedule: 'fixed' | 'range';
  date: string | null;
  startDate: string | null;
  endDate: string | null;
  amount: number;
}) {
  if (expense.schedule === 'fixed') {
    return expense.date ? [{ date: expense.date, amount: round2(expense.amount) }] : [];
  }
  const days = eachDay(expense.startDate ?? '', expense.endDate ?? '');
  if (days.length === 0) return [];
  const base = Math.floor((expense.amount * 100) / days.length) / 100;
  let used = 0;
  return days.map((date, index) => {
    const amount = index === days.length - 1 ? round2(expense.amount - used) : base;
    used = round2(used + amount);
    return { date, amount };
  });
}
