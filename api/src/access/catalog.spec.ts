import { describe, expect, it } from 'vitest';
import { blankPermissions, coversPermissions, normalizePermissions, permissionsForGroup } from './catalog.js';

describe('role permissions', () => {
  it('gives nothing for a role that does not exist', () => {
    expect(permissionsForGroup('role-gone', null)).toEqual(blankPermissions(false));
    expect(permissionsForGroup(null, null)).toEqual(blankPermissions(false));
  });

  it('keeps Admin complete even if a stored row says otherwise', () => {
    expect(permissionsForGroup('admin', { sales: { view: false } }).sales.delete).toBe(true);
  });

  it('starts Cashier with sales but not deletes, until the stock saves its own version', () => {
    expect(permissionsForGroup('cashier', null).sales).toEqual({ view: true, create: true, edit: false, delete: false });
    expect(permissionsForGroup('cashier', { sales: { view: true } }).sales.create).toBe(false);
  });

  it('drops unknown modules, unknown actions, and anything that is not exactly true', () => {
    const result = normalizePermissions({ sales: { view: 'yes', create: true }, sms: { delete: true }, hacking: { view: true } });
    expect(result.sales).toEqual({ view: false, create: true, edit: false, delete: false });
    expect(result.sms.delete).toBe(false);
    expect(result.hacking).toBeUndefined();
  });

  it('compares roles permission by permission', () => {
    const cashier = permissionsForGroup('cashier', null);
    expect(coversPermissions(blankPermissions(true), cashier)).toBe(true);
    expect(coversPermissions(cashier, blankPermissions(true))).toBe(false);
  });
});
