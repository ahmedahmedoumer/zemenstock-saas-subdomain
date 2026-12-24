import type { OfflineDatabase, SqlRow } from "@/lib/offline/db";

export async function rememberServerId(
  db: OfflineDatabase,
  tenantId: string,
  entityType: string,
  localId: string,
  serverId: string,
) {
  await db.run(
    "INSERT OR REPLACE INTO id_map (tenant_id, entity_type, local_id, server_id) VALUES (?, ?, ?, ?)",
    [tenantId, entityType, localId, serverId],
  );
}

export async function serverIdOf(db: OfflineDatabase, tenantId: string, entityType: string, localId: string) {
  if (!localId) return localId;
  const mapped = await db.get<{ server_id: string }>(
    "SELECT server_id FROM id_map WHERE tenant_id = ? AND entity_type = ? AND local_id = ?",
    [tenantId, entityType, localId],
  );
  if (mapped?.server_id) return mapped.server_id;
  const table = tableFor(entityType);
  if (!table) return localId;
  const row = await db.get<{ server_id: string | null }>(`SELECT server_id FROM ${table} WHERE id = ? OR server_id = ?`, [localId, localId]);
  return row?.server_id || localId;
}

export async function localIdOf(db: OfflineDatabase, tenantId: string, entityType: string, serverOrLocal: string) {
  const mapped = await db.get<{ local_id: string }>(
    "SELECT local_id FROM id_map WHERE tenant_id = ? AND entity_type = ? AND (local_id = ? OR server_id = ?)",
    [tenantId, entityType, serverOrLocal, serverOrLocal],
  );
  if (mapped?.local_id) return mapped.local_id;
  const table = tableFor(entityType);
  if (!table) return serverOrLocal;
  const row = await db.get<{ id: string }>(`SELECT id FROM ${table} WHERE id = ? OR server_id = ?`, [serverOrLocal, serverOrLocal]);
  return row?.id ?? serverOrLocal;
}

export async function resolveOutboundId(db: OfflineDatabase, tenantId: string, entityType: string, id: string) {
  return serverIdOf(db, tenantId, entityType, id);
}

function tableFor(entityType: string) {
  switch (entityType) {
    case "product":
      return "products";
    case "warehouse":
      return "warehouses";
    case "person":
      return "people";
    case "sale":
      return "sales";
    case "purchase":
      return "purchases";
    case "bank":
      return "banks";
    case "stock_transfer":
      return "stock_transfers";
    case "stock_adjustment":
    case "stock_withdrawal":
      return "stock_adjustments";
    case "sale_return":
    case "purchase_return":
      return "stock_returns";
    case "payment":
      return "payments";
    default:
      return null;
  }
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function rowText(row: SqlRow, key: string) {
  const value = row[key];
  return value == null ? null : String(value);
}
