export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete'] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];
export type PermissionFlags = Record<PermissionAction, boolean>;
export type PermissionMap = Record<string, PermissionFlags>;

const all: PermissionAction[] = [...PERMISSION_ACTIONS];

/** The ids match the catalogs in the web and phone apps. */
export const PERMISSION_CATALOG = [
  { id: 'dashboard', actions: ['view'] },
  { id: 'profit', actions: ['view'] },
  { id: 'view-others', actions: ['view'] },
  { id: 'products', actions: all },
  { id: 'adjustment', actions: all },
  { id: 'production', actions: all },
  { id: 'quotations', actions: all },
  { id: 'purchases', actions: all },
  { id: 'purchase-return', actions: all },
  { id: 'sales', actions: all },
  { id: 'sales-return', actions: all },
  { id: 'transfer', actions: all },
  { id: 'expenses', actions: all },
  { id: 'accounting', actions: all },
  { id: 'people', actions: all },
  { id: 'hrm', actions: all },
  { id: 'user-role', actions: all },
  { id: 'unit', actions: all },
  { id: 'currency', actions: all },
  { id: 'setting', actions: all },
  { id: 'store', actions: all },
  { id: 'sms', actions: ['view', 'create'] },
  { id: 'reports', actions: all },
] as const satisfies ReadonlyArray<{ id: string; actions: readonly PermissionAction[] }>;

export type PermissionModule = (typeof PERMISSION_CATALOG)[number]['id'];

export const ADMIN_GROUP_ID = 'admin';
export const CASHIER_GROUP_ID = 'cashier';

export function blankPermissions(allowed = false): PermissionMap {
  return Object.fromEntries(
    PERMISSION_CATALOG.map((item) => [
      item.id,
      Object.fromEntries(
        PERMISSION_ACTIONS.map((action) => [action, allowed && (item.actions as readonly PermissionAction[]).includes(action)]),
      ) as PermissionFlags,
    ]),
  );
}

/** Keeps only known modules and actions, and only an explicit true switches one on. */
export function normalizePermissions(value: unknown): PermissionMap {
  const next = blankPermissions(false);
  if (!value || typeof value !== 'object') return next;
  const source = value as Record<string, Partial<PermissionFlags> | undefined>;
  for (const item of PERMISSION_CATALOG) {
    if (!Object.hasOwn(source, item.id)) continue;
    for (const action of item.actions) next[item.id][action] = source[item.id]?.[action] === true;
  }
  return next;
}

export function cashierPermissions(): PermissionMap {
  const next = blankPermissions(false);
  for (const id of ['sales', 'sales-return', 'purchases', 'purchase-return', 'people']) {
    next[id] = { view: true, create: true, edit: false, delete: false };
  }
  return next;
}

/** An unknown or missing role gives nothing. */
export function permissionsForGroup(groupId: string | null | undefined, stored: unknown): PermissionMap {
  if (groupId === ADMIN_GROUP_ID) return blankPermissions(true);
  if (stored) return normalizePermissions(stored);
  if (groupId === CASHIER_GROUP_ID) return cashierPermissions();
  return blankPermissions(false);
}

/** True when everything `wanted` switches on is also on in `held`. */
export function coversPermissions(held: PermissionMap, wanted: PermissionMap) {
  return PERMISSION_CATALOG.every((item) =>
    PERMISSION_ACTIONS.every((action) => !wanted[item.id]?.[action] || held[item.id]?.[action] === true),
  );
}
