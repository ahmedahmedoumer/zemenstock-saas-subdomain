import { NetworkError, request } from "@/lib/http";
import { requireDatabase } from "@/lib/offline/context";
import { cacheReply, readCachedReply } from "@/lib/offline/reply-cache";

/** Records made on this phone, with the id the server gave each. Null while one waits to be sent. */
async function knownIds() {
  const { db } = await requireDatabase();
  const tables = ["people", "products", "warehouses", "banks", "expense_categories"];
  return db.all<{ id: string; server_id: string | null }>(
    tables.map((table) => `SELECT id, server_id FROM ${table} WHERE server_id IS NULL OR server_id <> id`).join(" UNION ALL "),
  );
}

function swapIds<T>(value: T, swap: (id: string) => string): T {
  if (typeof value === "string") return swap(value) as T;
  if (Array.isArray(value)) return value.map((item) => swapIds(item, swap)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, swapIds(item, swap)])) as T;
  }
  return value;
}

/** Reads a page the phone has no table for, and shows the last answer while there is no connection. */
export async function readOnline<T>(path: string): Promise<T> {
  const key = `GET ${path}` as const;
  let answer: T | null;
  try {
    answer = await request<T>(path);
    await cacheReply(key, answer);
  } catch (error) {
    if (!(error instanceof NetworkError)) throw error;
    answer = await readCachedReply<T>(key);
    if (answer === null) throw new Error("This page needs a connection the first time it is opened.");
  }
  const local = new Map((await knownIds()).map((row) => [row.server_id, row.id]));
  return local.size ? swapIds(answer, (id) => local.get(id) ?? id) : answer;
}

/** Sends a change that only works with a connection, such as payroll. */
export async function sendOnline<T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const server = new Map((await knownIds()).map((row) => [row.id, row.server_id]));
  const swap = (id: string) => {
    const known = server.get(id);
    if (known === null) throw new Error("This uses a record that is not synced yet. Sync first, then try again.");
    return known ?? id;
  };
  const target = path.split("/").map(swap).join("/");
  try {
    return await request<T>(target, { method, body: body === undefined ? undefined : JSON.stringify(swapIds(body, swap)) });
  } catch (error) {
    if (error instanceof NetworkError) throw new Error("This needs an internet connection. Nothing was saved.");
    throw error;
  }
}
