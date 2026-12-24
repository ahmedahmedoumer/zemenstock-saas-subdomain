import { describe, expect, it } from 'vitest';
import { runWithTenant } from './context.js';
import { stampInsert, stampTenant } from './scope.js';
import { normalizeEmail, normalizePhone, slugError, slugFromHost, slugifyStockName } from './slug.js';

describe('stock slugs', () => {
  it('builds a subdomain from the stock name', () => {
    expect(slugifyStockName('Abebe Shop')).toBe('abebe-shop');
    expect(slugError('abebe-shop')).toBeNull();
    expect(slugError('api')).toMatch(/reserved/);
    expect(slugError('a')).toMatch(/two letters/);
  });

  it('reads the tenant from the host and checks contact details', () => {
    expect(slugFromHost('abebe-shop.zemenstock.com', 'zemenstock.com')).toBe('abebe-shop');
    expect(slugFromHost('api.zemenstock.com', 'zemenstock.com')).toBeNull();
    expect(slugFromHost('zemenstock.com', 'zemenstock.com')).toBeNull();
    expect(slugFromHost('abebe-shop.localhost:3000', 'localhost')).toBe('abebe-shop');
    expect(slugFromHost('localhost:3000', 'localhost')).toBeNull();
    expect(normalizeEmail(' Owner@Abebe.ET ')).toBe('owner@abebe.et');
    expect(normalizeEmail('not-an-email')).toBeNull();
    expect(normalizePhone('+251 911 223 344')).toBe('+251911223344');
    expect(normalizePhone('123')).toBeNull();
  });
});

describe('stampTenant', () => {
  it('adds the current stock to a query for a tenant table', () => {
    const builder = {
      expressionMap: {
        aliasNamePrefixingEnabled: true,
        extraAppendedAndWhereCondition: undefined as string | undefined,
        parameters: {} as Record<string, unknown>,
        mainAlias: { name: 'warehouse', metadata: { columns: [{ propertyName: 'tenantId' }] } },
      },
    };
    runWithTenant('tenant-1', () => stampTenant(builder));
    expect(builder.expressionMap.extraAppendedAndWhereCondition).toBe('warehouse.tenantId = :__tenantScopeId');
    expect(builder.expressionMap.parameters).toEqual({ __tenantScopeId: 'tenant-1' });
  });

  it('leaves queries alone when no stock is selected', () => {
    const builder = {
      expressionMap: {
        extraAppendedAndWhereCondition: undefined as string | undefined,
        parameters: {} as Record<string, unknown>,
        mainAlias: { name: 'warehouse', metadata: { columns: [{ propertyName: 'tenantId' }] } },
      },
    };
    stampTenant(builder);
    expect(builder.expressionMap.extraAppendedAndWhereCondition).toBeUndefined();
  });

  it('matches no rows when the request has no stock', () => {
    const builder = {
      expressionMap: {
        extraAppendedAndWhereCondition: undefined as string | undefined,
        parameters: {} as Record<string, unknown>,
        mainAlias: { name: 'warehouse', metadata: { columns: [{ propertyName: 'tenantId' }] } },
      },
    };
    runWithTenant(null, () => stampTenant(builder));
    expect(builder.expressionMap.extraAppendedAndWhereCondition).toBe('1 = 0');
  });

  it('writes the current stock onto every inserted row', () => {
    const builder = {
      expressionMap: {
        valuesSet: [{ id: 'line-1' }, { id: 'line-2', tenantId: 'other-stock' }],
        mainAlias: { metadata: { columns: [{ propertyName: 'tenantId' }] } },
      },
    };
    runWithTenant('tenant-1', () => stampInsert(builder));
    expect(builder.expressionMap.valuesSet).toEqual([
      { id: 'line-1', tenantId: 'tenant-1' },
      { id: 'line-2', tenantId: 'tenant-1' },
    ]);
  });

  it('refuses an insert when the request has no stock', () => {
    const builder = {
      expressionMap: {
        valuesSet: [{ id: 'line-1' }],
        mainAlias: { metadata: { columns: [{ propertyName: 'tenantId' }] } },
      },
    };
    expect(() => runWithTenant(null, () => stampInsert(builder))).toThrow(/not tied to a stock/);
  });
});
