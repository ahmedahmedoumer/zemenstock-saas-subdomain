import { readTenantSlug } from "@/lib/tenant";
import { closeTenantDatabase, currentDatabase, openTenantDatabase, type OfflineDatabase } from "@/lib/offline/db";

export type LocalSession = {
  slug: string;
  tenantId: string;
  userId: string | null;
  email: string | null;
};

let session: LocalSession | null = null;

export function currentSession() {
  return session;
}

export function setLocalSession(next: LocalSession | null) {
  session = next;
}

export async function requireDatabase(): Promise<{ db: OfflineDatabase; session: LocalSession }> {
  const slug = session?.slug || (await readTenantSlug());
  if (!slug) throw new Error("Enter the stock address.");
  const db = currentDatabase()?.slug === slug ? currentDatabase()! : await openTenantDatabase(slug);
  const tenantId = session?.tenantId || slug;
  if (!session) session = { slug, tenantId, userId: null, email: null };
  return { db, session: { ...session, slug, tenantId } };
}

export async function bindTenant(input: { slug: string; tenantId?: string | null; userId?: string | null; email?: string | null }) {
  const db = await openTenantDatabase(input.slug);
  const tenantId = input.tenantId?.trim() || session?.tenantId || input.slug;
  session = {
    slug: input.slug,
    tenantId,
    userId: input.userId ?? session?.userId ?? null,
    email: input.email ?? session?.email ?? null,
  };
  if (tenantId !== input.slug) {
    await rekeyTenant(db, input.slug, tenantId);
  }
  return { db, session };
}

const TENANT_TABLES = [
  "products",
  "categories",
  "units",
  "warehouses",
  "inventory_balances",
  "batches",
  "people",
  "sales",
  "sale_items",
  "purchases",
  "purchase_items",
  "stock_transfers",
  "stock_transfer_items",
  "stock_adjustments",
  "stock_adjustment_items",
  "stock_returns",
  "stock_return_items",
  "payments",
  "banks",
  "stock_movements",
  "company_settings",
  "entitlements_cache",
  "reply_cache",
  "id_map",
  "sync_queue",
  "sync_metadata",
  "sync_conflicts",
];

async function rekeyTenant(db: OfflineDatabase, from: string, to: string) {
  if (!from || !to || from === to) return;
  for (const table of TENANT_TABLES) {
    await db.run(`UPDATE ${table} SET tenant_id = ? WHERE tenant_id = ?`, [to, from]).catch(() => undefined);
  }
}

export async function releaseTenant() {
  session = null;
  await closeTenantDatabase();
}

export function nowIso() {
  return new Date().toISOString();
}

export function asNumber(value: unknown, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function asText(value: unknown) {
  return typeof value === "string" ? value : value == null ? null : String(value);
}

export function asBool(value: unknown) {
  return value === true || value === 1 || value === "1";
}
