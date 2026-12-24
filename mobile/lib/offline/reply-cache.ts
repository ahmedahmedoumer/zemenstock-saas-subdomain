import { nowIso, requireDatabase } from "@/lib/offline/context";

type ReplyKey = "access" | "pulled-access" | "roles";

/** Keeps the last answer from the server for the open stock, for when the phone is offline. */
export async function cacheReply(key: ReplyKey, payload: unknown) {
  const { db, session } = await requireDatabase();
  await db.run("INSERT OR REPLACE INTO reply_cache (tenant_id, reply_key, user_id, payload, updated_at) VALUES (?, ?, ?, ?, ?)", [
    session.tenantId,
    key,
    session.userId ?? "",
    JSON.stringify(payload),
    nowIso(),
  ]);
}

export async function readCachedReply<T>(key: ReplyKey): Promise<T | null> {
  const { db, session } = await requireDatabase();
  const row = await db.get<{ payload: string }>("SELECT payload FROM reply_cache WHERE tenant_id = ? AND reply_key = ? AND user_id = ?", [
    session.tenantId,
    key,
    session.userId ?? "",
  ]);
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}
