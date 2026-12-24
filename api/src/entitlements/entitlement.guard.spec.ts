import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { runWithTenant } from '../tenancy/context.js';
import { AllowExpired, RequiresModule } from './entitlement.decorators.js';
import { EntitlementGuard } from './entitlement.guard.js';
import { EntitlementsService, toEntitlements } from './entitlements.service.js';

@RequiresModule('sales')
class SalesRoutes {
  list() {}
  @RequiresModule(['accounting', 'sales'])
  payslip() {}
}

@RequiresModule('products', { readable: true })
class ProductRoutes {
  list() {}
}

class CoreRoutes {
  dashboard() {}
  @AllowExpired()
  entitlements() {}
}

type Row = { packageName: string; status: string; expiresAt: Date | null; modules: unknown; maxProducts: number | null; maxWarehouses: number | null };

function row(patch: Partial<Row> = {}): Row {
  return { packageName: 'Starter', status: 'paid', expiresAt: null, modules: null, maxProducts: null, maxWarehouses: null, ...patch };
}

function service(subscription: Row | undefined) {
  const dataSource = { query: vi.fn(async () => (subscription ? [subscription] : [])) } as unknown as DataSource;
  return new EntitlementsService(dataSource);
}

function context(target: object, handler: string, method = 'GET') {
  return {
    getType: () => 'http',
    getClass: () => target,
    getHandler: () => (target as { prototype: Record<string, unknown> }).prototype[handler],
    switchToHttp: () => ({ getRequest: () => ({ method }) }),
  } as unknown as ExecutionContext;
}

function check(subscription: Row | undefined, target: object, handler: string, method = 'GET') {
  const guard = new EntitlementGuard(new Reflector(), service(subscription));
  return runWithTenant('tenant-1', () => guard.canActivate(context(target, handler, method)));
}

const past = new Date(Date.now() - 60_000);
const future = new Date(Date.now() + 60_000);

describe('toEntitlements', () => {
  it('leaves a stock without a package open', () => {
    const open = toEntitlements(undefined);
    expect(open.restricted).toBe(false);
    expect(open.expired).toBe(false);
    expect(open.modules).toContain('sales');
    expect(open.maxProducts).toBeNull();
  });

  it('treats a package saved without a module list as every module', () => {
    expect(toEntitlements(row()).modules).toContain('transfer');
    expect(toEntitlements(row()).modules).toContain('ai');
  });

  it('keeps only known modules and reads the limits', () => {
    const result = toEntitlements(row({ modules: ['sales', 'nonsense'], maxProducts: 50, maxWarehouses: 2 }));
    expect(result.modules).toEqual(['sales']);
    expect(result.maxProducts).toBe(50);
    expect(result.maxWarehouses).toBe(2);
  });

  it('expires at the stored moment', () => {
    expect(toEntitlements(row({ expiresAt: past })).expired).toBe(true);
    expect(toEntitlements(row({ expiresAt: future })).expired).toBe(false);
  });
});

describe('EntitlementGuard', () => {
  it('lets a stock without a package through', async () => {
    await expect(check(undefined, SalesRoutes, 'list')).resolves.toBe(true);
  });

  it('allows a module the package includes', async () => {
    await expect(check(row({ modules: ['sales'] }), SalesRoutes, 'list')).resolves.toBe(true);
  });

  it('rejects a module the package leaves out', async () => {
    await expect(check(row({ modules: ['purchases'] }), SalesRoutes, 'list')).rejects.toMatchObject({
      response: { code: 'module_disabled', message: expect.stringContaining('Sales') },
    });
  });

  it('lets a handler rule replace the controller rule', async () => {
    await expect(check(row({ modules: ['accounting'] }), SalesRoutes, 'payslip', 'POST')).resolves.toBe(true);
  });

  it('keeps shared lookups readable but blocks changes', async () => {
    const subscription = row({ modules: ['sales'] });
    await expect(check(subscription, ProductRoutes, 'list', 'GET')).resolves.toBe(true);
    await expect(check(subscription, ProductRoutes, 'list', 'POST')).rejects.toMatchObject({ response: { code: 'module_disabled' } });
  });

  it('leaves routes without a module open', async () => {
    await expect(check(row({ modules: [] }), CoreRoutes, 'dashboard')).resolves.toBe(true);
  });

  it('blocks everything after the package expires, except routes marked to stay open', async () => {
    const subscription = row({ expiresAt: past });
    await expect(check(subscription, CoreRoutes, 'dashboard')).rejects.toMatchObject({ response: { code: 'package_expired' } });
    await expect(check(subscription, SalesRoutes, 'list')).rejects.toMatchObject({ response: { code: 'package_expired' } });
    await expect(check(subscription, CoreRoutes, 'entitlements')).resolves.toBe(true);
  });
});

describe('assertRoom', () => {
  it('stops a save past the package limit', async () => {
    const limited = service(row({ maxProducts: 10 }));
    await runWithTenant('tenant-1', async () => {
      await expect(limited.assertRoom('products', 9)).resolves.toBeUndefined();
      await expect(limited.assertRoom('products', 10)).rejects.toMatchObject({ response: { code: 'limit_reached' } });
      await expect(limited.assertRoom('products', 5, 6)).rejects.toMatchObject({ response: { code: 'limit_reached' } });
      await expect(limited.assertRoom('warehouses', 99)).resolves.toBeUndefined();
    });
  });
});
