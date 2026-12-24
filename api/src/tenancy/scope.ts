import { DeleteQueryBuilder, InsertQueryBuilder, SelectQueryBuilder, UpdateQueryBuilder } from 'typeorm';
import { currentTenantId, insideTenantContext } from './context.js';

type TenantColumn = { propertyName: string };

type StampTarget = {
  expressionMap: {
    aliasNamePrefixingEnabled?: boolean;
    extraAppendedAndWhereCondition?: string;
    parameters?: Record<string, unknown>;
    mainAlias?: {
      name?: string;
      metadata?: { columns?: TenantColumn[] };
    };
  };
};

type InsertRow = Record<string, unknown>;

type InsertTarget = {
  expressionMap: {
    valuesSet?: InsertRow | InsertRow[];
    mainAlias?: { metadata?: { columns?: TenantColumn[] } };
  };
};

const builders = [SelectQueryBuilder, UpdateQueryBuilder, DeleteQueryBuilder];

let installed = false;

export function installTenantScope() {
  if (installed) return;
  installed = true;
  for (const Builder of builders) {
    const original = Builder.prototype.getQuery;
    Builder.prototype.getQuery = function tenantScopedGetQuery(this: StampTarget) {
      stampTenant(this);
      return original.call(this);
    };
  }
  const originalInsert = InsertQueryBuilder.prototype.execute;
  InsertQueryBuilder.prototype.execute = function tenantScopedInsert(this: InsertTarget) {
    stampInsert(this);
    return originalInsert.call(this);
  };
}

type ScopedAlias = { hasMetadata?: boolean; metadata?: { columns?: TenantColumn[] } };

/** TypeORM's own tables, such as `migrations`, have no entity, and asking for its metadata throws. */
function hasTenantColumn(alias: ScopedAlias | undefined) {
  if (!alias || alias.hasMetadata === false) return false;
  return (alias.metadata?.columns ?? []).some((column) => column.propertyName === 'tenantId');
}

export function stampTenant(builder: StampTarget) {
  const map = builder.expressionMap;
  const alias = map.mainAlias;
  if (!hasTenantColumn(alias)) return;
  if (!insideTenantContext()) return;
  const tenantId = currentTenantId();
  if (!tenantId) {
    map.extraAppendedAndWhereCondition = '1 = 0';
    return;
  }
  const column = map.aliasNamePrefixingEnabled === false || !alias?.name ? 'tenantId' : `${alias.name}.tenantId`;
  map.extraAppendedAndWhereCondition = `${column} = :__tenantScopeId`;
  map.parameters = map.parameters ?? {};
  map.parameters.__tenantScopeId = tenantId;
}

export function stampInsert(builder: InsertTarget) {
  if (!hasTenantColumn(builder.expressionMap.mainAlias)) return;
  if (!insideTenantContext()) return;
  const tenantId = currentTenantId();
  if (!tenantId) throw new Error('This request is not tied to a stock.');
  const values = builder.expressionMap.valuesSet;
  const rows = Array.isArray(values) ? values : values ? [values] : [];
  for (const row of rows) {
    if (row && typeof row === 'object') row.tenantId = tenantId;
  }
}
