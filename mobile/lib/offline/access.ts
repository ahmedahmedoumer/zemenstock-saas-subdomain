import type { StaffAccess } from "@/lib/api";
import { request } from "@/lib/http";
import { hideRecords, requireDatabase } from "@/lib/offline/context";
import { cacheReply, readCachedReply, readPulledAccess, writePulledAccess } from "@/lib/offline/reply-cache";
import { roleAllows, type PermissionAction } from "@/lib/permissions";

export async function refreshAccess() {
  const access = await request<StaffAccess>("/access/me");
  await cacheReply("access", access);
  return access;
}

export function readAccess() {
  return readCachedReply<StaffAccess>("access");
}

/** Stops a change before it is saved and queued, when the server would only turn it down later. */
export async function assertAllowed(module: string, action: PermissionAction) {
  if (!roleAllows(await readAccess(), module, action)) throw new Error("Your role does not allow this.");
}

/** Identifies what a person can see, whatever order the server lists it in. */
export function accessFingerprint(access: StaffAccess) {
  if (access.owner) return "owner";
  const modules = Object.keys(access.permissions)
    .sort()
    .map((module) => `${module}:${roleAllows(access, module, "open") ? 1 : 0}`);
  return [access.actorId ?? "", access.allWarehouses ? "all" : [...access.warehouseIds].sort().join(","), ...modules].join("|");
}

/**
 * Hides the records already on the phone when the person may now see different ones, and starts the
 * next pull from the beginning. The pull brings back what they can still see. Changes waiting to be
 * sent stay.
 */
export async function forgetWhenAccessChanged(access: StaffAccess) {
  const next = accessFingerprint(access);
  const previous = await readPulledAccess();
  if (previous === next) return;
  if (previous !== null || !access.owner) {
    const { db } = await requireDatabase();
    await db.transaction(hideRecords);
  }
  await writePulledAccess(next);
}
