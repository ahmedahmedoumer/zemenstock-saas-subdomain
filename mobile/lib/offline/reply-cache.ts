import { nowIso, parseJson, requireDatabase } from "@/lib/offline/context";
import type { SqlValue } from "@/lib/offline/db";

type ReplyKey = "access" | "roles" | `GET ${string}`;

/** Keeps the last answer from the server for the signed-in person, for when the phone is offline. */
export async function cacheReply(key: ReplyKey, payload: unknown) {
  const { session } = await requireDatabase();
  await write(key, session.userId ?? "", payload);
}

export async function readCachedReply<T>(key: ReplyKey): Promise<T | null> {
  const { session } = await requireDatabase();
  return read<T>(key, session.userId ?? "");
}

/** What the records on this phone were filtered by. It belongs to the stock's file, whoever is signed in. */
export function writePulledAccess(fingerprint: string) {
  return write("pulled-access", "*", fingerprint);
}

export function readPulledAccess() {
  return read<string>("pulled-access", "*");
}

async function write(key: string, userId: string, payload: unknown) {
  const { db } = await requireDatabase();
  await db.run("INSERT OR REPLACE INTO reply_cache (tenant_id, reply_key, user_id, payload, updated_at) VALUES (?, ?, ?, ?, ?)", [
    db.slug,
    key,
    userId,
    JSON.stringify(payload),
    nowIso(),
  ]);
}

async function read<T>(key: string, userId: string): Promise<T | null> {
  const { db } = await requireDatabase();
  const params: SqlValue[] = [db.slug, key, userId];
  const row = await db.get<{ payload: string }>("SELECT payload FROM reply_cache WHERE tenant_id = ? AND reply_key = ? AND user_id = ?", params);
  return row ? parseJson<T | null>(row.payload, null) : null;
}
