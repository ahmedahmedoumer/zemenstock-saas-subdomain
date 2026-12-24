import { nowIso, requireDatabase } from "@/lib/offline/context";
import { forgetWhenAccessChanged } from "@/lib/offline/access";
import { applyPullPage, markSynced } from "@/lib/offline/apply";
import { resolveOutboundId } from "@/lib/offline/map";
import { backoffMs, dependenciesReady, markQueueStatus, pendingOperations, queueCounts } from "@/lib/offline/queue";
import { pullChanges, pushOperations, toPushOperation } from "@/lib/offline/remote";
import type { SyncQueueItem } from "@/lib/offline/types";
import { uuidv7 } from "@/lib/offline/ids";

type Listener = () => void;

let running = false;
let inflight: Promise<ReturnType<typeof syncRuntime>> | null = null;
let lastError: string | null = null;
let progress: { done: number; total: number } | null = null;
const listeners = new Set<Listener>();

export function onSyncChange(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function syncRuntime() {
  return { running, lastError, progress };
}

export async function synchronize(reason = "manual") {
  if (inflight) return inflight;
  inflight = runSynchronize(reason).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function runSynchronize(reason: string) {
  running = true;
  lastError = null;
  notify();
  try {
    const { db, session } = await requireDatabase();
    await db.run("UPDATE sync_queue SET status = 'pending' WHERE tenant_id = ? AND status = 'syncing'", [session.tenantId]);
    await pushAll();
    await pullAll();
    await db.run("UPDATE sync_metadata SET last_synced_at = ?, last_error = NULL WHERE tenant_id = ? OR tenant_id = ?", [
      nowIso(),
      session.tenantId,
      session.slug,
    ]);
    lastError = null;
  } catch (error) {
    lastError = error instanceof Error ? error.message : "Synchronization failed";
    try {
      const { db, session } = await requireDatabase();
      await db.run("UPDATE sync_metadata SET last_error = ? WHERE tenant_id = ? OR tenant_id = ?", [lastError, session.tenantId, session.slug]);
    } catch {
      // The local database may not be open yet.
    }
    if (reason !== "background") {
      // Foreground callers surface the error through the sync snapshot.
    }
  } finally {
    running = false;
    progress = null;
    notify();
  }
  return syncRuntime();
}

async function pushAll() {
  const { db, session } = await requireDatabase();
  const completed = new Set<string>();
  const open = await db.all<{ id: string }>("SELECT id FROM sync_queue WHERE tenant_id = ? AND status IN ('pending', 'failed', 'syncing')", [
    session.tenantId,
  ]);
  const unresolved = new Set(open.map((row) => row.id));
  let batch = await pendingOperations(db, session.tenantId, 40);
  const total = batch.length;
  let done = 0;
  progress = { done, total };
  notify();
  while (batch.length) {
    const ready: SyncQueueItem[] = [];
    for (const item of batch) {
      if (item.retryCount > 0) {
        const wait = backoffMs(item.retryCount);
        const age = Date.now() - new Date(item.createdAt).getTime();
        if (item.status === "failed" && age < wait) continue;
      }
      const depends = item.dependsOn ? (JSON.parse(item.dependsOn) as string[]) : [];
      const mappedDepends: string[] = [];
      let blocked = false;
      for (const localId of depends) {
        const pending = await db.get<{ id: string }>(
          "SELECT id FROM sync_queue WHERE tenant_id = ? AND entity_id = ? AND status IN ('pending', 'failed', 'syncing', 'conflict') LIMIT 1",
          [session.tenantId, localId],
        );
        if (pending) {
          blocked = true;
          break;
        }
        mappedDepends.push(localId);
      }
      if (blocked) continue;
      if (!dependenciesReady(item, completed, unresolved)) continue;
      ready.push(item);
    }
    if (!ready.length) break;
    const payload = [];
    for (const item of ready) {
      await markQueueStatus(db, item.id, "syncing");
      payload.push(toPushOperation(item, await rewritePayload(item)));
    }
    const meta = await db.get<{ device_id: string }>("SELECT device_id FROM sync_metadata WHERE tenant_id = ? OR tenant_id = ?", [
      session.tenantId,
      session.slug,
    ]);
    const response = await pushOperations({ deviceId: meta?.device_id ?? uuidv7(), operations: payload });
    for (const result of response.results) {
      const item = ready.find((entry) => entry.id === result.operationId);
      if (!item) continue;
      if (result.status === "synced") {
        await markQueueStatus(db, item.id, "synced");
        await markSynced(db, session.tenantId, item.entityType, item.entityId, result.serverId, result.record);
        completed.add(item.id);
        unresolved.delete(item.id);
      } else if (result.status === "conflict") {
        await markQueueStatus(db, item.id, "conflict", result.message ?? "Conflict");
        await db.run(
          `INSERT INTO sync_conflicts (id, tenant_id, entity_type, entity_id, operation_id, code, message, details, created_at, resolved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
          [
            uuidv7(),
            session.tenantId,
            item.entityType,
            item.entityId,
            item.id,
            result.code ?? "conflict",
            result.message ?? "This change needs attention",
            result.details ? JSON.stringify(result.details) : null,
            nowIso(),
          ],
        );
        await markEntity(db, item, "conflict");
      } else {
        await markQueueStatus(db, item.id, "failed", result.message ?? "Synchronization failed", true);
        await markEntity(db, item, "failed");
      }
      done += 1;
      progress = { done, total };
      notify();
    }
    batch = await pendingOperations(db, session.tenantId, 40);
  }
}

async function pullAll() {
  await forgetWhenAccessChanged();
  const { db, session } = await requireDatabase();
  let meta = await db.get<{ cursor: string | null }>("SELECT cursor FROM sync_metadata WHERE tenant_id = ? OR tenant_id = ?", [
    session.tenantId,
    session.slug,
  ]);
  let cursor = meta?.cursor ?? null;
  for (let page = 0; page < 50; page += 1) {
    const pulled = await pullChanges(cursor, 200);
    await applyPullPage(db, session.tenantId, pulled);
    cursor = pulled.cursor;
    await db.run("UPDATE sync_metadata SET cursor = ?, last_push_at = ? WHERE tenant_id = ? OR tenant_id = ?", [
      cursor,
      nowIso(),
      session.tenantId,
      session.slug,
    ]);
    if (!pulled.hasMore) break;
  }
}

async function rewritePayload(item: SyncQueueItem) {
  const { db, session } = await requireDatabase();
  const payload = JSON.parse(item.payload) as Record<string, unknown>;
  const mapId = async (entityType: string, value: unknown) =>
    typeof value === "string" && value ? resolveOutboundId(db, session.tenantId, entityType, value) : value;
  if (payload.partyId) payload.partyId = await mapId("person", payload.partyId);
  if (payload.warehouseId) payload.warehouseId = await mapId("warehouse", payload.warehouseId);
  if (payload.fromWarehouseId) payload.fromWarehouseId = await mapId("warehouse", payload.fromWarehouseId);
  if (payload.toWarehouseId) payload.toWarehouseId = await mapId("warehouse", payload.toWarehouseId);
  if (payload.receiverId) payload.receiverId = await mapId("person", payload.receiverId);
  if (payload.documentId) payload.documentId = await mapId(payload.kind === "purchase" ? "purchase" : "sale", payload.documentId);
  if (payload.sourceId) payload.sourceId = await mapId(item.entityType === "purchase_return" ? "purchase" : "sale", payload.sourceId);
  if (payload.id) {
    const mapped = await mapId(item.entityType === "stock_withdrawal" ? "stock_adjustment" : item.entityType, payload.id);
    payload.id = mapped;
  }
  if (Array.isArray(payload.lines)) {
    payload.lines = await Promise.all(
      (payload.lines as Record<string, unknown>[]).map(async (line) => ({
        ...line,
        productId: await mapId("product", line.productId),
      })),
    );
  }
  if (payload.bankId) payload.bankId = await mapId("bank", payload.bankId);
  return payload;
}

async function markEntity(db: Awaited<ReturnType<typeof requireDatabase>>["db"], item: SyncQueueItem, status: "failed" | "conflict") {
  const table =
    item.entityType === "sale"
      ? "sales"
      : item.entityType === "purchase"
        ? "purchases"
        : item.entityType === "product"
          ? "products"
          : item.entityType === "payment"
            ? "payments"
            : null;
  if (!table) return;
  await db.run(`UPDATE ${table} SET sync_status = ? WHERE id = ?`, [status, item.entityId]);
}

export async function readSyncSnapshot(online: boolean) {
  try {
    const { db, session } = await requireDatabase();
    const counts = await queueCounts(db, session.tenantId);
    const meta = await db.get<{ last_synced_at: string | null; last_error: string | null }>(
      "SELECT last_synced_at, last_error FROM sync_metadata WHERE tenant_id = ? OR tenant_id = ?",
      [session.tenantId, session.slug],
    );
    return {
      online,
      syncing: running,
      lastSyncedAt: meta?.last_synced_at ?? null,
      pendingCount: counts.pendingCount,
      failedCount: counts.failedCount,
      conflictCount: counts.conflictCount,
      progress,
      lastError: lastError ?? meta?.last_error ?? null,
    };
  } catch {
    return {
      online,
      syncing: running,
      lastSyncedAt: null,
      pendingCount: 0,
      failedCount: 0,
      conflictCount: 0,
      progress,
      lastError,
    };
  }
}

function notify() {
  for (const listener of listeners) listener();
}
