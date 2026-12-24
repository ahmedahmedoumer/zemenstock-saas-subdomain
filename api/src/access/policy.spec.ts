import { describe, expect, it } from 'vitest';
import { normalizePermissions } from './catalog.js';
import { runWithAccess, type StaffAccess } from './context.js';
import { assertWarehouse, can, canSeePayment, enforcedReportScope, visibleRows } from './policy.js';

function staff(permissions: Record<string, unknown>, rest: Partial<StaffAccess> = {}): StaffAccess {
  return {
    owner: false,
    userId: 'user-1',
    personId: 'person-1',
    permissions: normalizePermissions(permissions),
    allWarehouses: false,
    warehouseIds: ['north'],
    ...rest,
  };
}

const view = { view: true };
const rows = [
  { id: 'mine', warehouseId: 'north', createdById: 'person-1' },
  { id: 'before-person', warehouseId: 'north', createdById: 'user-1' },
  { id: 'colleague', warehouseId: 'north', createdById: 'person-2' },
  { id: 'elsewhere', warehouseId: 'south', createdById: 'person-1' },
];
const seen = (access: StaffAccess | null) => runWithAccess(access, () => visibleRows('sales', rows).map((row) => row.id));

describe('what a role can see', () => {
  it('shows staff their own records in their own warehouses', () => {
    expect(seen(staff({ sales: view }))).toEqual(['mine', 'before-person']);
  });

  it('adds colleagues with view-others, still inside the assigned warehouses', () => {
    expect(seen(staff({ sales: view, 'view-others': view }))).toEqual(['mine', 'before-person', 'colleague']);
  });

  it('shows nothing without the module, and everything to the owner and to system work', () => {
    expect(seen(staff({ 'view-others': view }, { allWarehouses: true }))).toEqual([]);
    expect(seen(staff({}, { owner: true }))).toHaveLength(4);
    expect(seen(null)).toHaveLength(4);
  });

  it('shows a payment to accounting or to whoever can see that kind of document', () => {
    const payment = { source: 'sale', warehouseId: 'north', createdById: 'person-1' };
    const check = (permissions: Record<string, unknown>) => runWithAccess(staff(permissions), () => canSeePayment(payment));
    expect(check({ accounting: view })).toBe(true);
    expect(check({ sales: view })).toBe(true);
    expect(check({ purchases: view })).toBe(false);
  });
});

describe('what a role can do', () => {
  it('checks the exact action', () => {
    runWithAccess(staff({ sales: { create: true } }), () => {
      expect(can('sales', 'create')).toBe(true);
      expect(can('sales', 'open')).toBe(true);
      expect(can('sales', 'delete')).toBe(false);
    });
  });

  it('refuses work in a warehouse the person is not assigned to', () => {
    runWithAccess(staff({}), () => {
      expect(() => assertWarehouse('north')).not.toThrow();
      expect(() => assertWarehouse('south')).toThrow('not assigned');
    });
  });
});

describe('dashboard scope', () => {
  it('never reads an unassigned person as every warehouse', () => {
    expect(runWithAccess(staff({}, { warehouseIds: [] }), enforcedReportScope)).toEqual({
      actorId: 'person-1',
      warehouseIds: 'none',
      includeProfit: '0',
    });
  });

  it('leaves the owner alone', () => {
    expect(runWithAccess(staff({}, { owner: true }), enforcedReportScope)).toBeNull();
  });
});
