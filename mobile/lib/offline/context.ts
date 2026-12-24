import { setRequestAccount } from "@/lib/request-account";
import { readTenantSlug } from "@/lib/tenant";
import { closeTenantDatabase, currentDatabase, openTenantDatabase, type OfflineDatabase, type SqlRow } from "@/lib/offline/db";

export type LocalSession = {
  slug: string;
  /** Marks the stock's rows. Each stock has its own file, so its address is enough. */
  tenantId: string;
  userId: string | null;
  email: string | null;
};

let session: LocalSession | null = null;

export function currentSession() {
  return session;
}

export async function requireDatabase(): Promise<{ db: OfflineDatabase; session: LocalSession }> {
  const slug = session?.slug || (await readTenantSlug());
  if (!slug) throw new Error("Enter the stock address.");
  const open = currentDatabase();
  const db = open?.slug === slug ? open : await openTenantDatabase(slug);
  if (session?.slug !== slug) session = { slug, tenantId: slug, userId: null, email: null };
  return { db, session };
}

export async function bindTenant(input: { slug: string; userId?: string | null; email?: string | null }) {
  const same = session?.slug === input.slug ? session : null;
  const next: LocalSession = {
    slug: input.slug,
    tenantId: input.slug,
    userId: input.userId ?? same?.userId ?? null,
    email: input.email ?? same?.email ?? null,
  };
  const db = await openTenantDatabase(input.slug);
  if (next.userId && next.userId !== same?.userId) await claim(db, next.userId);
  session = next;
  setRequestAccount(next.userId);
  return { db, session: next };
}

/** Someone else's records leave the screens as soon as another person signs in to the same stock. */
async function claim(db: OfflineDatabase, userId: string) {
  const meta = await db.get<{ user_id: string | null }>("SELECT user_id FROM sync_metadata WHERE tenant_id = ?", [db.slug]);
  if (meta?.user_id === userId) return;
  await db.transaction(async (tx) => {
    if (meta?.user_id) await hideRecords(tx);
    await tx.run("UPDATE sync_metadata SET user_id = ? WHERE tenant_id = ?", [userId, tx.slug]);
  });
}

/** The tables the server fills, by the kind of record it sends. */
export const RECORD_TABLES = {
  product: "products",
  warehouse: "warehouses",
  person: "people",
  unit: "units",
  bank: "banks",
  sale: "sales",
  purchase: "purchases",
  payment: "payments",
  stock_adjustment: "stock_adjustments",
  stock_transfer: "stock_transfers",
  sale_return: "stock_returns",
  purchase_return: "stock_returns",
  expense: "expenses",
  expense_category: "expense_categories",
} as const;

export function tableOf(entityType: string): string | null {
  if (entityType === "stock_withdrawal") return RECORD_TABLES.stock_adjustment;
  return RECORD_TABLES[entityType as keyof typeof RECORD_TABLES] ?? null;
}

/** A record with an unsent change, or with a payment or return waiting on it. */
export const HAS_UNSENT_CHANGE = "IN (SELECT entity_id FROM sync_queue UNION SELECT document_id FROM sync_queue WHERE document_id IS NOT NULL)";

/** Hides everything the server sent and starts the next pull from the beginning, which brings back what still exists. */
export async function hideRecords(db: OfflineDatabase) {
  const stamped = nowIso();
  for (const table of new Set(Object.values(RECORD_TABLES))) {
    const waiting = table === "payments" ? " AND confirmation = 'server'" : "";
    await db.run(`UPDATE ${table} SET deleted_at = ? WHERE deleted_at IS NULL${waiting} AND id NOT ${HAS_UNSENT_CHANGE}`, [stamped]);
  }
  await db.run("UPDATE sync_metadata SET cursor = NULL WHERE tenant_id = ?", [db.slug]);
}

export async function releaseTenant() {
  session = null;
  setRequestAccount(null);
  await closeTenantDatabase();
}

/** Shops are in Ethiopia, three hours ahead of UTC all year. The server counts its days the same way. */
const SHOP_OFFSET_MS = 3 * 3_600_000;

/** The shop's calendar day of a moment. A plain day stays as it is. */
export function dayOf(value: string) {
  if (value.length <= 10) return value;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? value.slice(0, 10) : new Date(time + SHOP_OFFSET_MS).toISOString().slice(0, 10);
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

export function emptyToNull(value: string | null | undefined) {
  return value?.trim() || null;
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function groupRows(rows: SqlRow[], column: string) {
  const groups = new Map<string, SqlRow[]>();
  for (const row of rows) {
    const key = String(row[column]);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}
