import { readStored, writeStored, deleteStored } from "@/lib/device-store";
import { bindTenant, releaseTenant } from "@/lib/offline/context";
import { lastSeenTenantId } from "@/lib/http";

const SESSION_KEY = "zemen-offline-session";

export type OfflineAuthSession = {
  userId: string;
  email: string;
  name: string | null;
  tenantSlug: string;
  tenantId: string | null;
  savedAt: string;
};

export async function persistOfflineSession(input: Omit<OfflineAuthSession, "savedAt" | "tenantId"> & { tenantId?: string | null }) {
  const record: OfflineAuthSession = {
    userId: input.userId,
    email: input.email,
    name: input.name,
    tenantSlug: input.tenantSlug,
    tenantId: input.tenantId ?? lastSeenTenantId(),
    savedAt: new Date().toISOString(),
  };
  await writeStored(SESSION_KEY, JSON.stringify(record));
  await bindTenant({ slug: record.tenantSlug, tenantId: record.tenantId, userId: record.userId, email: record.email });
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

export async function clearOfflineSession() {
  await deleteStored(SESSION_KEY);
  await releaseTenant();
}

export async function restoreOfflineSession(slug: string | null) {
  const saved = await readOfflineSession();
  if (!saved || !slug || saved.tenantSlug !== slug) return null;
  await bindTenant({ slug: saved.tenantSlug, tenantId: saved.tenantId, userId: saved.userId, email: saved.email });
  return saved;
}
