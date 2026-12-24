import type { DataSource } from 'typeorm';
import { blankPermissions, permissionsForGroup } from './catalog.js';
import type { StaffAccess } from './context.js';

type AccessRow = {
  role: string;
  personId?: string | null;
  personOwner?: boolean | null;
  permissionGroupId?: string | null;
  permissions?: unknown;
  allWarehouses?: boolean | null;
  warehouseId?: string | null;
  warehouseIds?: string | null;
  disabledAt?: Date | null;
};

/** The login belongs to the stock, and someone there switched it off. */
export const ACCOUNT_DISABLED = 'disabled';

/**
 * What a login may do in a stock, or null when it is not a member. The login is matched to its
 * People record by email, and a member without one gets no permissions. Read on every request, so
 * switching an account off closes it at once, on every device.
 */
export async function resolveStaffAccess(dataSource: DataSource, tenantId: string, userId: string): Promise<StaffAccess | typeof ACCOUNT_DISABLED | null> {
  const rows: AccessRow[] = await dataSource.query(
    `select m.role, p.id as "personId", p.owner as "personOwner", p."permissionGroupId", g.permissions,
            p."allWarehouses", p."warehouseId", p."warehouseIds", p."disabledAt"
     from memberships m
     join "user" u on u.id = m."userId"
     left join people p
       on p."tenantId" = m."tenantId" and p.role = 'user' and lower(trim(p.email)) = lower(trim(u.email))
     left join permission_groups g on g."tenantId" = m."tenantId" and g.id = p."permissionGroupId"
     where m."userId" = $1 and m."tenantId" = $2
     order by p.owner desc nulls last, p."createdAt" asc
     limit 1`,
    [userId, tenantId],
  );
  const row = rows[0];
  if (!row) return null;
  const personId = row.personId ?? null;
  if (row.role === 'owner' || row.personOwner) {
    return { owner: true, userId, personId, permissions: blankPermissions(true), allWarehouses: true, warehouseIds: [] };
  }
  if (row.disabledAt) return ACCOUNT_DISABLED;
  const assigned = (row.warehouseIds ?? '').split(',').filter(Boolean);
  if (!assigned.length && row.warehouseId) assigned.push(row.warehouseId);
  return {
    owner: false,
    userId,
    personId,
    permissions: personId ? permissionsForGroup(row.permissionGroupId, row.permissions) : blankPermissions(false),
    allWarehouses: Boolean(row.allWarehouses),
    warehouseIds: assigned,
  };
}
