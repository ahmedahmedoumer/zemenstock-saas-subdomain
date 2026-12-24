import { asNumber, nowIso, parseJson, requireDatabase, tableOf } from "@/lib/offline/context";
import type { OfflineDatabase, SqlRow } from "@/lib/offline/db";
import { notifyWriteQueued } from "@/lib/offline/bus";
import { undoMovements } from "@/lib/offline/ledger";
import type { EntityType, OperationType, SyncQueueItem } from "@/lib/offline/types";

export type QueuedOperation = {
  /** Made by the caller, so the stock and payments the change makes can carry it. */
  id: string;
  entityType: EntityType;
  entityId: string;
  operationType: OperationType;
  payload: unknown;
  dependsOn?: (string | null | undefined)[];
  documentId?: string;
};

/** Call inside the transaction that saves the change, so one is never stored without the other. */
export async function enqueueOperation(db: OfflineDatabase, input: QueuedOperation) {
  const { session } = await requireDatabase();
  const dependsOn = [...new Set(input.dependsOn?.filter(Boolean))];
  await db.run(
    `INSERT INTO sync_queue (id, entity_type, entity_id, operation_type, tenant_id, payload, created_at, status, depends_on, document_id, idempotency_key, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    [
      input.id,
      input.entityType,
      input.entityId,
      input.operationType,
      db.slug,
      JSON.stringify(input.payload),
      nowIso(),
      dependsOn.length ? JSON.stringify(dependsOn) : null,
      input.documentId ?? null,
      input.id,
      session.userId,
    ],
  );
  db.afterCommit(notifyWriteQueued);
}

/** Every unsent change in the order it was made, without its contents. */
export async function openOperations(db: OfflineDatabase): Promise<SyncQueueItem[]> {
  const rows = await db.all<SqlRow>(
    `SELECT id, entity_type, entity_id, operation_type, status, depends_on, document_id, user_id, retry_count, next_attempt_at
     FROM sync_queue ORDER BY rowid ASC`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    entityType: row.entity_type as EntityType,
    entityId: String(row.entity_id),
    operationType: row.operation_type as OperationType,
    status: row.status as SyncQueueItem["status"],
    dependsOn: parseJson<string[]>(row.depends_on, []),
    documentId: row.document_id == null ? null : String(row.document_id),
    userId: row.user_id == null ? null : String(row.user_id),
    retryCount: asNumber(row.retry_count),
    nextAttemptAt: row.next_attempt_at == null ? null : String(row.next_attempt_at),
  }));
}

const TAKES_STOCK = new Set<EntityType>(["sale", "stock_adjustment", "stock_withdrawal", "purchase_return", "stock_transfer"]);
const MOVES_STOCK = new Set<EntityType>(["product", "purchase", "sale", "stock_adjustment", "stock_withdrawal", "sale_return", "purchase_return"]);

/**
 * The changes that can be sent now, oldest first. One waits while an earlier change to the same
 * record, or one it builds on, is still open.
 */
export function readyOperations(items: SyncQueueItem[], options: { userId: string | null; now: string; limit: number }) {
  const ready: SyncQueueItem[] = [];
  const open = new Map<string, { always: boolean }>();
  const openDocuments = new Set<string>();
  const stockComing = new Set<string>();
  for (const item of items) {
    const created = item.operationType !== "update" && item.operationType !== "delete";
    const trade = item.entityType === "sale" || item.entityType === "purchase";
    const waits =
      open.has(item.entityId) ||
      (trade && openDocuments.has(item.entityId)) ||
      (item.documentId !== null && open.has(item.documentId)) ||
      item.dependsOn.some((id) => open.get(id)?.always) ||
      // Selling what an earlier purchase brings in needs that purchase to arrive first.
      (TAKES_STOCK.has(item.entityType) && item.dependsOn.some((id) => stockComing.has(id)));
    const sendable =
      !waits &&
      item.status !== "conflict" &&
      (item.userId === null || item.userId === options.userId) &&
      (item.nextAttemptAt === null || item.nextAttemptAt <= options.now);
    if (sendable && ready.length < options.limit) ready.push(item);
    else if (MOVES_STOCK.has(item.entityType) && item.status !== "conflict") {
      for (const id of item.entityType === "product" ? [item.entityId] : item.dependsOn) stockComing.add(id);
    }
    // A changed price does not hold up sales of the product. A product the server does not have does.
    const always = created || trade || Boolean(open.get(item.entityId)?.always);
    open.set(item.entityId, { always });
    if (item.documentId) openDocuments.add(item.documentId);
  }
  return ready;
}

/** Half a second at first, doubling to five minutes. */
export function backoffMs(retryCount: number) {
  return Math.min(5 * 60_000, 500 * 2 ** Math.min(Math.max(retryCount, 0), 12));
}

export async function queueCounts(db: OfflineDatabase) {
  const row = await db.get<{ pending: number; failed: number; conflicts: number }>(
    `SELECT COALESCE(SUM(status <> 'conflict'), 0) as pending, COALESCE(SUM(status = 'failed'), 0) as failed,
            COALESCE(SUM(status = 'conflict'), 0) as conflicts FROM sync_queue`,
  );
  return {
    pendingCount: asNumber(row?.pending),
    failedCount: asNumber(row?.failed),
    conflictCount: asNumber(row?.conflicts),
  };
}

/** Sends the failed changes on the next sync instead of waiting for their turn. */
export async function retryFailedOperations() {
  const { db } = await requireDatabase();
  await db.run("UPDATE sync_queue SET status = 'pending', last_error = NULL, next_attempt_at = NULL WHERE status = 'failed'");
}

/** Refuses to delete a record that a change still waiting to be sent uses. */
export async function assertNotWaitedOn(db: OfflineDatabase, entityId: string) {
  const waiting = (await openOperations(db)).some((item) => item.dependsOn.includes(entityId));
  if (waiting) throw new Error("A change that is not synced yet uses this. Sync first, then delete it.");
}

/**
 * Drops a record that never left the phone, with everything waiting on it. False when some of it was
 * sent already: the server may have it even though the answer never came, so it needs a real delete.
 */
export async function forgetUnsent(db: OfflineDatabase, entityId: string) {
  const rows = await db.all<{ id: string; operation_type: string; attempted_at: string | null }>(
    "SELECT id, operation_type, attempted_at FROM sync_queue WHERE entity_id = ? OR document_id = ?",
    [entityId, entityId],
  );
  const created = rows.some((row) => row.operation_type !== "update" && row.operation_type !== "delete");
  if (!created || rows.some((row) => row.attempted_at !== null)) return false;
  await discardOperations(db, rows.map((row) => row.id));
  return true;
}

/** Takes changes back on this phone: their stock, their payments and, for a new record, the record. */
export async function discardOperations(db: OfflineDatabase, ids: string[]) {
  for (const id of ids) {
    const row = await db.get<{ entity_type: string; entity_id: string; operation_type: string }>(
      "SELECT entity_type, entity_id, operation_type FROM sync_queue WHERE id = ?",
      [id],
    );
    if (!row) continue;
    await undoMovements(db, id);
    await db.run("DELETE FROM payments WHERE operation_id = ? AND confirmation = 'local'", [id]);
    const table = tableOf(row.entity_type);
    if (table && row.operation_type !== "update" && row.operation_type !== "delete") {
      await db.run(`DELETE FROM ${table} WHERE id = ? AND server_id IS NULL`, [row.entity_id]);
    }
    await db.run("DELETE FROM sync_queue WHERE id = ?", [id]);
    await db.run("DELETE FROM sync_conflicts WHERE operation_id = ?", [id]);
  }
}
