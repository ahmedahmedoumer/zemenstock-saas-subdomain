import { BadRequestException } from '@nestjs/common';
import { Between, type FindOperator } from 'typeorm';
import { recordTime } from './clock.js';
import { dayOf, round2 } from './money.js';

/**
 * A database condition for records made from the first day to the last, counted in the shop's own days.
 * Either end can be left open. Undefined when neither is given.
 */
export function madeBetween(from: string | undefined, to: string | undefined): FindOperator<Date> | undefined {
  const { from: first, to: last } = dayRange(from, to);
  if (!first && !last) return undefined;
  return Between(new Date(`${first ?? '0001-01-01'}T00:00:00.000+03:00`), new Date(`${last ?? '9999-12-31'}T23:59:59.999+03:00`));
}

/** Checks the start and end dates a report was asked for. An empty one means that end is open. */
export function dayRange(from: string | undefined, to: string | undefined) {
  const first = typeof from === 'string' && from.trim() ? parseDay(from.trim(), 'Start date') : undefined;
  const last = typeof to === 'string' && to.trim() ? parseDay(to.trim(), 'End date') : undefined;
  if (first && last && first > last) throw new BadRequestException('Start date must be on or before the end date');
  return { from: first, to: last };
}

export function instantOnDay(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return recordTime();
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
  const day = dayOf(isoValue);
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
