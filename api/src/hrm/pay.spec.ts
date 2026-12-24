import { describe, expect, it } from 'vitest';
import { daysInMonth, eachDay, marksForPay, planPay, statusOnHoliday, unpaidLeaveDays } from './pay.js';

describe('planPay', () => {
  it('counts the days in the month', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2024-02')).toBe(29);
  });

  it('lists each day in a leave range', () => {
    expect(eachDay('2026-03-01', '2026-03-03')).toEqual(['2026-03-01', '2026-03-02', '2026-03-03']);
    expect(eachDay('2026-03-05', '2026-03-01')).toEqual([]);
  });

  it('pays unmarked days and deducts absent and half days', () => {
    const pay = planPay({
      month: '2026-02',
      salary: 2800,
      marks: ['absent', 'absent', 'half', 'leave', 'present'],
    });
    expect(pay.days).toBe(28);
    expect(pay.unpaid).toBe(2.5);
    expect(pay.deduction).toBe(250);
    expect(pay.net).toBe(2550);
    expect(pay.leave).toBe(1);
  });

  it('does not count absent or half days that fall on a holiday', () => {
    const holidays = new Set(['2026-12-25']);
    expect(
      marksForPay(
        [
          { day: '2026-12-24', status: 'absent' },
          { day: '2026-12-25', status: 'absent' },
          { day: '2026-12-25', status: 'half' },
          { day: '2026-12-26', status: 'present' },
        ],
        holidays,
      ),
    ).toEqual(['absent', 'present']);
    expect(statusOnHoliday('absent', true)).toBe('present');
    expect(statusOnHoliday('half', true)).toBe('present');
    expect(statusOnHoliday('leave', true)).toBe('leave');
    expect(statusOnHoliday('absent', false)).toBe('absent');
  });

  it('deducts unpaid leave and leaves paid leave alone', () => {
    const pay = planPay({
      month: '2026-02',
      salary: 2800,
      marks: ['leave', 'leave', 'present'],
      unpaidLeaveDays: 1,
    });
    expect(pay.leave).toBe(2);
    expect(pay.unpaid).toBe(1);
    expect(pay.deduction).toBe(100);
    expect(pay.net).toBe(2700);
    expect(
      unpaidLeaveDays({
        month: '2026-12',
        holidays: new Set(['2026-12-25']),
        marks: [
          { day: '2026-12-24', status: 'leave' },
          { day: '2026-12-25', status: 'leave' },
          { day: '2026-12-26', status: 'leave' },
        ],
        ranges: [{ from: '2026-12-24', to: '2026-12-26' }],
      }),
    ).toBe(2);
  });

  it('does not pay more than the salary was reduced below zero', () => {
    const pay = planPay({ month: '2026-04', salary: 100, marks: Array.from({ length: 40 }, () => 'absent' as const) });
    expect(pay.deduction).toBe(133.33);
    expect(pay.net).toBe(0);
  });
});
