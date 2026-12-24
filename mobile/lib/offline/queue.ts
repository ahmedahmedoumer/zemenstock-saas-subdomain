import { requireDatabase, nowIso } from "@/lib/offline/context";
import { uuidv7 } from "@/lib/offline/ids";
import type { EntityType, OperationType, SyncQueueItem, SyncStatus } from "@/lib/offline/types";
import { SYNC_PRIORITY } from "@/lib/offline/types";
import type { OfflineDatabase, SqlRow } from "@/lib/offline/db";
import { notifyWriteQueued } from "@/lib/offline/bus";

export async function enqueueOperation(
  db: OfflineDatabase,
  input: {
    entityType: EntityType;
    entityId: string;
    operationType: OperationType;
    tenantId: string;
    payload: unknown;
    dependsOn?: string[];
  },
) {
  const id = uuidv7();
  await db.run(
    `INSERT INTO sync_queue (
      id, entity_type, entity_id, operation_type, tenant_id, payload, created_at,
      retry_count, status, depends_on, last_error, idempotency_key, priority
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?, NULL, ?, ?)`,
    [
      id,
      input.entityType,
      input.entityId,
      input.operationType,
      input.tenantId,
      JSON.stringify(input.payload),
      nowIso(),
      input.dependsOn?.length ? JSON.stringify(input.dependsOn) : null,
      id,
      SYNC_PRIORITY[input.entityType],
    ],
  );
  notifyWriteQueued();
  return id;
}

export async function pendingOperations(db: OfflineDatabase, tenantId: string, limit = 50) {
  const rows = await db.all<SqlRow>(
    `SELECT * FROM sync_queue
     WHERE tenant_id = ? AND status IN ('pending', 'failed')
     ORDER BY priority ASC, created_at ASC
     LIMIT ?`,
    [tenantId, limit],
  );
  return rows.map(toQueueItem);
}

export async function markQueueStatus(
  db: OfflineDatabase,
  id: string,
  status: SyncStatus,
  error?: string | null,
  retry = false,
) {
  if (retry) {
    await db.run(
      "UPDATE sync_queue SET status = ?, last_error = ?, retry_count = retry_count + 1 WHERE id = ?",
      [status, error ?? null, id],
    );
    return;
  }
  await db.run("UPDATE sync_queue SET status = ?, last_error = ? WHERE id = ?", [status, error ?? null, id]);
}

export async function queueCounts(db: OfflineDatabase, tenantId: string) {
  const pending = await db.get<{ count: number }>(
    "SELECT COUNT(*) as count FROM sync_queue WHERE tenant_id = ? AND status IN ('pending', 'syncing', 'failed')",
    [tenantId],
  );
  const failed = await db.get<{ count: number }>(
    "SELECT COUNT(*) as count FROM sync_queue WHERE tenant_id = ? AND status = 'failed'",
    [tenantId],
  );
  const conflicts = await db.get<{ count: number }>(
    "SELECT COUNT(*) as count FROM sync_conflicts WHERE tenant_id = ? AND resolved_at IS NULL",
    [tenantId],
  );
  return {
    pendingCount: Number(pending?.count ?? 0),
    failedCount: Number(failed?.count ?? 0),
    conflictCount: Number(conflicts?.count ?? 0),
  };
}

export async function retryFailedOperations() {
  const { db, session } = await requireDatabase();
  await db.run("UPDATE sync_queue SET status = 'pending', last_error = NULL WHERE tenant_id = ? AND status = 'failed'", [
    session.tenantId,
  ]);
}

export { backoffMs, dependenciesReady } from "@/lib/offline/queue-helpers";

function toQueueItem(row: SqlRow): SyncQueueItem {
  return {
    id: String(row.id),
    entityType: row.entity_type as SyncQueueItem["entityType"],
    entityId: String(row.entity_id),
    operationType: row.operation_type as SyncQueueItem["operationType"],
    tenantId: String(row.tenant_id),
    payload: String(row.payload),
    createdAt: String(row.created_at),
    retryCount: Number(row.retry_count ?? 0),
    status: row.status as SyncQueueItem["status"],
    dependsOn: row.depends_on == null ? null : String(row.depends_on),
    lastError: row.last_error == null ? null : String(row.last_error),
    idempotencyKey: String(row.idempotency_key),
    priority: Number(row.priority ?? 100),
  };
}
