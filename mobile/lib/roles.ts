import type { Person } from "@/lib/api";
import { readStored } from "@/lib/device-store";
import { request } from "@/lib/http";
import { cacheReply, readCachedReply } from "@/lib/offline/reply-cache";
import { defaultPermissionGroups, normalizePermissions, type PermissionGroup, type PermissionMap } from "@/lib/permissions";

/** Where roles were kept before they belonged to the stock. One list served every stock on the phone. */
const deviceRolesKey = "zemen-permission-groups";

type RoleBody = { name: string; description: string; permissions: PermissionMap };

/** The stock's roles, or the last copy this phone saw while it is offline. */
export async function readPermissionGroups(): Promise<PermissionGroup[]> {
  try {
    const groups = await request<PermissionGroup[]>("/permission-groups");
    await cacheReply("roles", groups);
    return groups;
  } catch {
    return (await readCachedReply<PermissionGroup[]>("roles")) ?? defaultPermissionGroups();
  }
}

export function createRole(body: RoleBody & { id?: string }) {
  return request<PermissionGroup>("/permission-groups", { method: "POST", body: JSON.stringify(body) });
}

export function updateRole(id: string, body: RoleBody) {
  return request<PermissionGroup>(`/permission-groups/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteRole(id: string) {
  return request<{ deleted: boolean }>(`/permission-groups/${id}`, { method: "DELETE" });
}

/** Roles kept on the phone that this stock's staff point at and the stock does not have yet. */
export function rolesToUpload(raw: string | null, people: Pick<Person, "permissionGroupId">[], existing: { id: string }[]) {
  let stored: unknown;
  try {
    stored = raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  const used = new Set(people.map((person) => person.permissionGroupId));
  const known = new Set(existing.map((group) => group.id));
  return (stored as (Partial<PermissionGroup> | null)[]).flatMap((group) => {
    if (!group?.id || !group.name || !/^role-[a-z0-9-]{1,60}$/.test(group.id)) return [];
    if (!used.has(group.id) || known.has(group.id)) return [];
    return [{ id: group.id, name: group.name, description: group.description ?? "", permissions: normalizePermissions(group.permissions) }];
  });
}

/** Hands the roles an owner made on this phone to the stock, so the staff who have them keep working. */
export async function uploadDeviceRoles(people: Person[]) {
  const raw = await readStored(deviceRolesKey);
  if (!raw) return;
  const existing = await request<PermissionGroup[]>("/permission-groups");
  for (const role of rolesToUpload(raw, people, existing)) await createRole(role);
}
