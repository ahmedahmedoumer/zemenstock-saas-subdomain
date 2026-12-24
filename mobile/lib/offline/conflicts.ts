import { parseJson, requireDatabase } from "@/lib/offline/context";
import { showStatus } from "@/lib/offline/engine";
import { discardOperations, openOperations } from "@/lib/offline/queue";
import type { OfflineDatabase } from "@/lib/offline/db";
import type { SyncQueueItem } from "@/lib/offline/types";

/** Sends a held change again. `keepMine` saves it over what someone else changed meanwhile. */
export async function sendAgain(operationId: string, options: { keepMine?: boolean } = {}) {
  const { db } = await requireDatabase();
  await db.transaction(async (tx) => {
    const row = await tx.get<{ payload: string; entity_type: string; entity_id: string }>(
      "SELECT payload, entity_type, entity_id FROM sync_queue WHERE id = ?",
      [operationId],
    );
    if (!row) return;
    const payload = parseJson<Record<string, unknown>>(row.payload, {});
    if (options.keepMine) payload.force = true;
    await tx.run("UPDATE sync_queue SET status = 'pending', last_error = NULL, next_attempt_at = NULL, payload = ? WHERE id = ?", [
      JSON.stringify(payload),
      operationId,
    ]);
    await tx.run("DELETE FROM sync_conflicts WHERE operation_id = ?", [operationId]);
    await showStatus(tx, row.entity_type, row.entity_id);
  });
}

/** Everything that goes when a change is dropped: later edits of the same record, and what needs a record it created. */
export function droppedWith(items: SyncQueueItem[], operationId: string) {
  const start = items.findIndex((item) => item.id === operationId);
  if (start < 0) return [];
  const dropped = [items[start]];
  const records = new Set([items[start].entityId]);
  const isNew = (item: SyncQueueItem) => item.operationType !== "update" && item.operationType !== "delete";
  const created = new Set(isNew(items[start]) ? [items[start].entityId] : []);
  for (const item of items.slice(start + 1)) {
    const needs = item.dependsOn.some((id) => created.has(id)) || (item.documentId !== null && created.has(item.documentId));
    if (!records.has(item.entityId) && !needs) continue;
    dropped.push(item);
    records.add(item.entityId);
    if (isNew(item)) created.add(item.entityId);
  }
  return dropped;
}

export async function countDropped(operationId: string) {
  const { db } = await requireDatabase();
  return droppedWith(await openOperations(db), operationId).length;
}

/** Drops a change and goes back to what the server has. The next sync reads it all again. */
export async function useServerVersion(operationId: string) {
  const { db } = await requireDatabase();
  await db.transaction(async (tx) => {
    const dropped = droppedWith(await openOperations(tx), operationId);
    await discardOperations(tx, dropped.map((item) => item.id));
    for (const item of dropped) {
      await showStatus(tx, item.entityType, item.entityId);
      if (item.documentId) await restorePaid(tx, item.documentId);
    }
    await tx.run("UPDATE sync_metadata SET cursor = NULL WHERE tenant_id = ?", [tx.slug]);
  });
}

/** Until the next sync, a document shows as paid only what its remaining payments add up to. */
async function restorePaid(db: OfflineDatabase, documentId: string) {
  for (const table of ["sales", "purchases"]) {
    await db.run(
      `UPDATE ${table} SET sync_status = 'synced',
         paid_amount = (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE source_id = ${table}.id AND deleted_at IS NULL)
       WHERE id = ? AND id NOT IN (SELECT entity_id FROM sync_queue)`,
      [documentId],
    );
  }
}
