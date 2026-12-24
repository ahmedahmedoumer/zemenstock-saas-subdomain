import { createPermissionGroup, getPermissionGroups, updatePermissionGroup } from "@/lib/api";
import { blankPermissions, permissionCatalog, type PermissionMap } from "@/lib/preferences";

/** Where roles were kept before they belonged to the stock. */
export const browserRolesKey = "zemen-permission-groups";

type StoredRole = { id: string; name: string; description: string; permissions: PermissionMap };

export function parseBrowserRoles(raw: string | null): StoredRole[] {
  let stored: unknown;
  try {
    stored = raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((item: Partial<StoredRole> | null) => {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string" || !item.name.trim() || !item.permissions) return [];
    const permissions = blankPermissions(false);
    for (const { id, actions } of permissionCatalog) {
      for (const action of actions) permissions[id][action] = Boolean(item.permissions[id]?.[action]);
    }
    return [{ id: item.id, name: item.name.trim(), description: item.description?.trim() ?? "", permissions }];
  });
}

/**
 * Uploads the roles an owner made in this browser, once, so the staff who have them keep working.
 * A role the stock already has wins over this browser's copy.
 */
export async function uploadBrowserRoles() {
  const raw = window.localStorage.getItem(browserRolesKey);
  if (raw === null) return false;
  const roles = parseBrowserRoles(raw);
  const existing = new Map((await getPermissionGroups()).map((group) => [group.id, group]));
  let uploaded = false;
  for (const { id, ...role } of roles) {
    const current = existing.get(id);
    if (id === "cashier" && current && !current.saved) await updatePermissionGroup(id, role);
    else if (/^role-[a-z0-9-]{1,60}$/.test(id) && !current) await createPermissionGroup({ id, ...role });
    else continue;
    uploaded = true;
  }
  window.localStorage.removeItem(browserRolesKey);
  return uploaded;
}
