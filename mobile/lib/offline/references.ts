import type { OfflineDatabase } from "@/lib/offline/db";

/** A number to show until the server gives the document its own. */
export async function nextReference(db: OfflineDatabase, table: string, prefix: string) {
  const row = await db.get<{ last: number | null }>(
    `SELECT MAX(CAST(SUBSTR(reference, ?) AS INTEGER)) as last FROM ${table} WHERE SUBSTR(reference, 1, ?) = ?`,
    [prefix.length + 2, prefix.length + 1, `${prefix}_`],
  );
  return `${prefix}_${String(Number(row?.last ?? 0) + 1).padStart(4, "0")}`;
}
