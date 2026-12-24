import { ForbiddenException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { currentTenantId } from '../tenancy/context.js';
import type { PermissionAction, PermissionModule } from './catalog.js';
import { limitedAccess, type StaffAccess } from './context.js';

/** `open` passes when the role has any action in the module, which is what shows it in the menus. */
export type AccessAction = PermissionAction | 'open';

export type RecordFacts = {
  warehouseIds: Array<string | null | undefined>;
  createdById?: string | null;
};

/** The tables a single record can be looked up in, and the columns that name its warehouses. */
const RECORDS = {
  sales: ['warehouseId'],
  sale_drafts: ['warehouseId'],
  purchases: ['warehouseId'],
  stock_returns: ['warehouseId'],
  quotations: ['warehouseId'],
  adjustments: ['warehouseId'],
  productions: ['warehouseId'],
  expenses: ['warehouseId'],
  transfers: ['fromWarehouseId', 'toWarehouseId'],
} as const satisfies Record<string, readonly string[]>;

export type RecordTable = keyof typeof RECORDS;

export function denied(message = 'Your role does not allow this.') {
  return new ForbiddenException({ statusCode: 403, code: 'not_allowed', message });
}

export function allows(access: StaffAccess, module: PermissionModule, action: AccessAction) {
  const flags = access.permissions[module];
  if (!flags) return false;
  return action === 'open' ? flags.view || flags.create || flags.edit || flags.delete : flags[action];
}

export function can(module: PermissionModule, action: AccessAction) {
  const access = limitedAccess();
  return !access || allows(access, module, action);
}

export function assertCan(modules: PermissionModule | PermissionModule[], action: AccessAction) {
  const list = Array.isArray(modules) ? modules : [modules];
  if (!list.some((module) => can(module, action))) throw denied();
}

export function assertWarehouse(warehouseId: string | null | undefined) {
  const access = limitedAccess();
  if (!access || access.allWarehouses || !warehouseId) return;
  if (!access.warehouseIds.includes(warehouseId)) throw denied('You are not assigned to this warehouse.');
}

function inWarehouses(access: StaffAccess, facts: RecordFacts) {
  if (access.allWarehouses) return true;
  const ids = facts.warehouseIds.filter((id): id is string => Boolean(id));
  return !ids.length || ids.some((id) => access.warehouseIds.includes(id));
}

function isOwn(access: StaffAccess, facts: RecordFacts) {
  if (allows(access, 'view-others', 'view')) return true;
  // Records made before the login had a People record carry the login's own id.
  return Boolean(facts.createdById) && (facts.createdById === access.personId || facts.createdById === access.userId);
}

export function canSee(module: PermissionModule, facts: RecordFacts) {
  const access = limitedAccess();
  if (!access) return true;
  return allows(access, module, 'open') && inWarehouses(access, facts) && isOwn(access, facts);
}

type Listed = {
  warehouseId?: string | null;
  fromWarehouseId?: string | null;
  toWarehouseId?: string | null;
  createdById?: string | null;
};

export function canSeeRow(module: PermissionModule, row: Listed) {
  return canSee(module, {
    warehouseIds: [row.warehouseId, row.fromWarehouseId, row.toWarehouseId],
    createdById: row.createdById,
  });
}

/** Drops the rows this person may not see. */
export function visibleRows<T extends Listed>(module: PermissionModule, rows: T[]) {
  return limitedAccess() ? rows.filter((row) => canSeeRow(module, row)) : rows;
}

const SOURCE_MODULE: Record<string, PermissionModule> = {
  sale: 'sales',
  purchase: 'purchases',
  'sale-return': 'sales-return',
  'purchase-return': 'purchase-return',
  expense: 'expenses',
};

/** A payment shows to accounting, and to whoever can see the kind of document it belongs to. */
export function canSeePayment(row: Listed & { source: string }) {
  if (canSeeRow('accounting', row)) return true;
  const module = SOURCE_MODULE[row.source];
  return Boolean(module) && canSeeRow(module, row);
}

/**
 * Refuses a record that belongs to another warehouse or another person. A missing record passes,
 * so the handler can answer with its own not-found message.
 */
export async function assertRecord(
  dataSource: DataSource,
  module: PermissionModule,
  table: RecordTable,
  id: string,
  options: { warehouseOnly?: boolean } = {},
) {
  const access = limitedAccess();
  if (!access) return;
  const columns: readonly string[] = RECORDS[table];
  const rows: Array<Record<string, string | null>> = await dataSource.query(
    `select "createdById", ${columns.map((column) => `"${column}"`).join(', ')} from ${table} where id = $1 and "tenantId" = $2 limit 1`,
    [id, currentTenantId()],
  );
  const row = rows[0];
  if (!row) return;
  const facts = { warehouseIds: columns.map((column) => row[column]), createdById: row.createdById };
  if (!inWarehouses(access, facts)) throw denied('You are not assigned to this warehouse.');
  if (!options.warehouseOnly && !canSee(module, facts)) throw denied('Your role does not include this record.');
}

/** Replaces whatever scope the browser asked for with the one this person really has. */
export function enforcedReportScope() {
  const access = limitedAccess();
  if (!access) return null;
  return {
    actorId: allows(access, 'view-others', 'view') ? undefined : (access.personId ?? access.userId),
    // An unassigned person matches no warehouse. An empty list would read as every warehouse.
    warehouseIds: access.allWarehouses ? undefined : access.warehouseIds.join(',') || 'none',
    includeProfit: allows(access, 'profit', 'view') ? '1' : '0',
  };
}
