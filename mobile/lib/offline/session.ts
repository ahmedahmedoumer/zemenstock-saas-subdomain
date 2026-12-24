import { readStored, writeStored, deleteStored } from "@/lib/device-store";
import { useAccountStatus } from "@/lib/account-status";
import { bindTenant, currentSession, releaseTenant } from "@/lib/offline/context";
import { deleteTenantDatabase } from "@/lib/offline/db";
import { stopSynchronizing } from "@/lib/offline/engine";

const SESSION_KEY = "zemen-offline-session";

export type OfflineAuthSession = {
  userId: string;
  email: string;
  name: string | null;
  tenantSlug: string;
  savedAt: string;
};

export async function persistOfflineSession(input: Omit<OfflineAuthSession, "savedAt">) {
  const record: OfflineAuthSession = { ...input, savedAt: new Date().toISOString() };
  await writeStored(SESSION_KEY, JSON.stringify(record));
  await bindTenant({ slug: record.tenantSlug, userId: record.userId, email: record.email });
  return record;
}

export async function readOfflineSession() {
  const raw = await readStored(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as OfflineAuthSession;
  } catch {
    return null;
  }
}

/** Signs out of this phone: the saved login and the stock's records both go. */
export async function clearOfflineSession() {
  const slug = currentSession()?.slug ?? (await readOfflineSession())?.tenantSlug;
  await deleteStored(SESSION_KEY);
  useAccountStatus.getState().setOff(false);
  await stopSynchronizing();
  await releaseTenant();
  if (slug) await deleteTenantDatabase(slug);
}

export async function restoreOfflineSession(slug: string | null) {
  const saved = await readOfflineSession();
  if (!saved || !slug || saved.tenantSlug !== slug) return null;
  await bindTenant({ slug: saved.tenantSlug, userId: saved.userId, email: saved.email });
  return saved;
}
