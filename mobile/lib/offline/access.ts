import type { StaffAccess } from "@/lib/api";
import { request } from "@/lib/http";
import { requireDatabase } from "@/lib/offline/context";
import { cacheReply, readCachedReply } from "@/lib/offline/reply-cache";
import { roleAllows, type PermissionAction } from "@/lib/permissions";

const DOCUMENT_TABLES = ["sales", "purchases", "payments", "stock_adjustments", "stock_transfers", "stock_returns"];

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
 * Hides the documents already on the phone when the person may now see different ones, and starts
 * the next pull from the beginning. The pull brings back what they can still see. Changes waiting
 * to be sent stay.
 */
export async function forgetWhenAccessChanged() {
  let access: StaffAccess;
  try {
    access = await refreshAccess();
  } catch {
    return;
  }
  const next = accessFingerprint(access);
  const previous = await readCachedReply<string>("pulled-access");
  if (previous === next) return;
  if (previous !== null || !access.owner) {
    const { db, session } = await requireDatabase();
    for (const table of DOCUMENT_TABLES) {
      await db.run(`UPDATE ${table} SET deleted_at = ? WHERE tenant_id = ? AND sync_status = 'synced' AND deleted_at IS NULL`, [
        new Date().toISOString(),
        session.tenantId,
      ]);
    }
    await db.run("UPDATE sync_metadata SET cursor = NULL WHERE tenant_id = ? OR tenant_id = ?", [session.tenantId, session.slug]);
  }
  await cacheReply("pulled-access", next);
}
