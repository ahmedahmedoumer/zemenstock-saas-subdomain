import { requireDatabase } from "@/lib/offline/context";

export async function documentSyncState(kind: "sale" | "purchase", id: string) {
  const { db } = await requireDatabase();
  const table = kind === "sale" ? "sales" : "purchases";
  const row = await db.get<{ sync_status: string; confirmation: string }>(
    `SELECT sync_status, confirmation FROM ${table} WHERE id = ? OR server_id = ?`,
    [id, id],
  );
  return {
    syncStatus: row?.sync_status ?? "local",
    confirmation: row?.confirmation ?? "local",
    confirmed: row?.confirmation === "server" && row?.sync_status === "synced",
  };
}
