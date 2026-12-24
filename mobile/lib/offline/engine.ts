import { ApiError, NetworkError, lastSeenTenantId } from "@/lib/http";
import { forgetWhenAccessChanged, refreshAccess } from "@/lib/offline/access";
import { RecordWriter } from "@/lib/offline/apply";
import { asNumber, hideRecords, nowIso, requireDatabase, tableOf } from "@/lib/offline/context";
import type { OfflineDatabase, SqlRow } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { confirmMovements } from "@/lib/offline/ledger";
import { backoffMs, openOperations, queueCounts, readyOperations } from "@/lib/offline/queue";
import { pullChanges, pushOperations, type PullPage, type PushResult, type ServerRecord } from "@/lib/offline/remote";
import type { SyncQueueItem, SyncSnapshot } from "@/lib/offline/types";

type Listener = () => void;

const PUSH_BATCH = 50;
/** Enough pages for a phone that was away for months. */
const PULL_PAGES = 500;

let running = false;
let inflight: Promise<void> | null = null;
let again = false;
let failures = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let lastError: string | null = null;
let signedOut = false;
/** The phone has a connection, but the server did not answer over it. To the person that is offline too. */
let unreachable = false;
let revision = 0;
let progress: { done: number; total: number } | null = null;
/** What the last pulls wrote. The server repeats the newest changes, and those need no second write. */
let pulled = new Map<string, string>();
const listeners = new Set<Listener>();

export function onSyncChange(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Sends what is waiting, then reads what changed. Asked for during a run, it runs once more after it. */
export async function synchronize() {
  if (inflight) {
    again = true;
    return inflight;
  }
  inflight = (async () => {
    do {
      again = false;
      await runOnce();
    } while (again && lastError === null);
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/** Waits for the current run, so the database can be closed. */
export async function stopSynchronizing() {
  again = false;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  await inflight?.catch(() => undefined);
  lastError = null;
  signedOut = false;
  unreachable = false;
  failures = 0;
  pulled = new Map();
  notify();
}

async function runOnce() {
  running = true;
  notify();
  let retryIn: number | null = null;
  try {
    const { db } = await requireDatabase();
    const access = await refreshAccess();
    await checkStock(db);
    await forgetWhenAccessChanged(access);
    await pushAll(db);
    await pullAll(db);
    await db.run("UPDATE sync_metadata SET last_synced_at = ?, last_error = NULL WHERE tenant_id = ?", [nowIso(), db.slug]);
    lastError = null;
    signedOut = false;
    unreachable = false;
    failures = 0;
    const next = await db.get<{ at: string | null }>("SELECT MIN(next_attempt_at) as at FROM sync_queue WHERE status = 'failed'");
    if (next?.at) retryIn = Math.max(new Date(next.at).getTime() - Date.now(), 1000);
  } catch (error) {
    lastError = error instanceof Error ? error.message : "Synchronization failed";
    const status = error instanceof ApiError ? error.status : 0;
    signedOut = status === 401;
    unreachable = error instanceof NetworkError;
    // A refusal is the same a second later. A lost connection or a busy server is worth another try.
    failures += 1;
    if (status === 0 || status === 408 || status === 429 || status >= 500) retryIn = backoffMs(failures);
    await requireDatabase()
      .then(({ db }) => db.run("UPDATE sync_metadata SET last_error = ? WHERE tenant_id = ?", [lastError, db.slug]))
      .catch(() => undefined);
  } finally {
    running = false;
    progress = null;
    notify();
  }
  if (retryIn !== null) scheduleRetry(retryIn);
}

let canRetry: () => boolean = () => false;

/** The connection watcher tells whether trying again on a timer makes sense. */
export function allowTimedRetries(check: () => boolean) {
  canRetry = check;
}

function scheduleRetry(delay: number) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  if (!canRetry()) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (canRetry()) void synchronize();
  }, delay);
}

/** An address can be given to a new stock after the old one is deleted. The old one's records must not meet it. */
async function checkStock(db: OfflineDatabase) {
  const serverId = lastSeenTenantId();
  if (!serverId) return;
  const meta = await db.get<{ server_tenant_id: string | null }>("SELECT server_tenant_id FROM sync_metadata WHERE tenant_id = ?", [db.slug]);
  if (meta?.server_tenant_id === serverId) return;
  await db.transaction(async (tx) => {
    if (meta?.server_tenant_id) {
      await tx.run("DELETE FROM sync_queue");
      await tx.run("DELETE FROM sync_conflicts");
      await tx.run("DELETE FROM stock_movements");
      await tx.run("DELETE FROM inventory_balances");
      await tx.run("DELETE FROM payments");
      await tx.run("DELETE FROM reply_cache");
      await tx.run("DELETE FROM company_settings");
      await hideRecords(tx);
    }
    await tx.run("UPDATE sync_metadata SET server_tenant_id = ? WHERE tenant_id = ?", [serverId, tx.slug]);
  });
}

async function pushAll(db: OfflineDatabase) {
  const { session } = await requireDatabase();
  const meta = await db.get<{ device_id: string }>("SELECT device_id FROM sync_metadata WHERE tenant_id = ?", [db.slug]);
  // Left over from a run that was cut off. The server answers a repeat with its first answer.
  await db.run("UPDATE sync_queue SET status = 'pending' WHERE status = 'syncing'");
  let done = 0;
  for (;;) {
    // Read in a transaction, so a change that is still being saved is not sent.
    const { batch, rows, total } = await db.transaction(async (tx) => {
      const open = await openOperations(tx);
      const now = nowIso();
      const ready = readyOperations(open, { userId: session.userId, now, limit: PUSH_BATCH });
      const marks = ready.map(() => "?").join(", ");
      const ids = ready.map((item) => item.id);
      if (ids.length) await tx.run(`UPDATE sync_queue SET status = 'syncing', attempted_at = ? WHERE id IN (${marks})`, [now, ...ids]);
      return {
        batch: ready,
        rows: ids.length ? await tx.all<SqlRow>(`SELECT * FROM sync_queue WHERE id IN (${marks}) ORDER BY rowid ASC`, ids) : [],
        total: open.length,
      };
    });
    if (!batch.length) return;
    progress = { done, total: done + total };
    notify();
    let results: PushResult[];
    try {
      ({ results } = await pushOperations(meta?.device_id ?? uuidv7(), rows));
    } catch (error) {
      await db.run("UPDATE sync_queue SET status = 'pending' WHERE status = 'syncing'");
      throw error;
    }
    const answers = new Map(results.map((result) => [result.operationId, result]));
    let settled = 0;
    await db.transaction(async (tx) => {
      const writer = new RecordWriter(tx);
      for (const item of batch) {
        const result = answers.get(item.id);
        if (!result) {
          await tx.run("UPDATE sync_queue SET status = 'pending' WHERE id = ?", [item.id]);
          continue;
        }
        if (result.status === "synced") await settle(tx, writer, item, result);
        else if (result.status === "conflict") await hold(tx, item, result);
        else {
          await postpone(tx, item, result);
          continue;
        }
        settled += 1;
      }
    });
    pulled = new Map();
    revision += 1;
    done += settled;
    if (!settled) return;
  }
}

/** The server saved the change. The phone's guesses give way to what it answered. */
async function settle(db: OfflineDatabase, writer: RecordWriter, item: SyncQueueItem, result: PushResult) {
  await confirmMovements(db, item.id);
  await db.run("DELETE FROM sync_queue WHERE id = ?", [item.id]);
  const table = tableOf(item.entityType);
  const isPayment = item.entityType === "payment";
  if (table && !isPayment && result.serverId) {
    await db.run(`UPDATE ${table} SET server_id = COALESCE(server_id, ?) WHERE id = ?`, [result.serverId, item.entityId]);
  }
  writer.forget();
  if (item.entityType === "settings") {
    await db.run("UPDATE company_settings SET sync_status = 'synced' WHERE tenant_id = ?", [db.slug]);
  }
  const document = isPayment ? item.documentId : item.entityId;
  if (result.payments && document) await writer.replacePayments(document, item.id, result.payments);
  if (item.operationType !== "delete" && result.record && typeof result.record === "object") {
    const type = isPayment ? await documentKind(db, document) : item.entityType === "stock_withdrawal" ? "stock_adjustment" : item.entityType;
    if (type) await writer.write(type, result.record as ServerRecord);
  }
  if (document) await showStatus(db, isPayment ? ((await documentKind(db, document)) ?? "sale") : item.entityType, document);
}

async function documentKind(db: OfflineDatabase, id: string | null) {
  if (!id) return null;
  return (await db.get("SELECT id FROM purchases WHERE id = ?", [id])) ? "purchase" : "sale";
}

/** Sending it again would get the same answer, so a person has to look at it. */
async function hold(db: OfflineDatabase, item: SyncQueueItem, result: PushResult) {
  const message = result.message ?? "This change needs attention";
  await db.run("UPDATE sync_queue SET status = 'conflict', last_error = ? WHERE id = ?", [message, item.id]);
  await db.run("DELETE FROM sync_conflicts WHERE operation_id = ?", [item.id]);
  await db.run(
    `INSERT INTO sync_conflicts (id, tenant_id, entity_type, entity_id, operation_id, code, message, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uuidv7(),
      db.slug,
      item.entityType,
      item.entityId,
      item.id,
      result.code ?? "conflict",
      message,
      result.details ? JSON.stringify(result.details) : null,
      nowIso(),
    ],
  );
  await showStatus(db, item.entityType, item.entityId);
}

async function postpone(db: OfflineDatabase, item: SyncQueueItem, result: PushResult) {
  await db.run("UPDATE sync_queue SET status = 'failed', last_error = ?, retry_count = retry_count + 1, next_attempt_at = ? WHERE id = ?", [
    result.message ?? "Synchronization failed",
    new Date(Date.now() + backoffMs(item.retryCount + 1)).toISOString(),
    item.id,
  ]);
  await showStatus(db, item.entityType, item.entityId);
}

/** Shows on the record the worst state among its unsent changes. */
export async function showStatus(db: OfflineDatabase, entityType: string, id: string) {
  const table = tableOf(entityType);
  if (!table) return;
  const rows = await db.all<{ status: string }>("SELECT status FROM sync_queue WHERE entity_id = ? OR document_id = ?", [id, id]);
  const states = new Set(rows.map((row) => row.status));
  const status = states.has("conflict") ? "conflict" : states.has("failed") ? "failed" : states.size ? "pending" : "synced";
  await db.run(`UPDATE ${table} SET sync_status = ? WHERE id = ?`, [status, id]);
}

async function pullAll(db: OfflineDatabase) {
  const meta = await db.get<{ cursor: string | null }>("SELECT cursor FROM sync_metadata WHERE tenant_id = ?", [db.slug]);
  let cursor = meta?.cursor ?? null;
  const seen = new Map<string, string>();
  for (let index = 0; index < PULL_PAGES; index += 1) {
    const page: PullPage = await pullChanges(cursor, 200);
    const changes = page.changes.filter((change) => {
      const key = `${change.entityType}:${change.entityId}`;
      const value = JSON.stringify([change.operation, change.record]);
      seen.set(key, value);
      return pulled.get(key) !== value;
    });
    await db.transaction(async (tx) => {
      if (page.snapshot || changes.length) await new RecordWriter(tx).page({ ...page, changes });
      await tx.run("UPDATE sync_metadata SET cursor = ?, last_push_at = ? WHERE tenant_id = ?", [page.cursor, nowIso(), tx.slug]);
    });
    if (page.snapshot || changes.length) {
      revision += 1;
      notify();
    }
    cursor = page.cursor;
    if (!page.hasMore) break;
  }
  pulled = seen;
}

export async function readSyncSnapshot(online: boolean): Promise<SyncSnapshot> {
  const base = { online: online && !unreachable, syncing: running, progress, signedOut, revision };
  try {
    const { db } = await requireDatabase();
    const counts = await queueCounts(db);
    const meta = await db.get<{ last_synced_at: string | null; last_error: string | null }>(
      "SELECT last_synced_at, last_error FROM sync_metadata WHERE tenant_id = ?",
      [db.slug],
    );
    return { ...base, ...counts, lastSyncedAt: meta?.last_synced_at ?? null, lastError: lastError ?? meta?.last_error ?? null };
  } catch {
    return { ...base, lastSyncedAt: null, pendingCount: 0, failedCount: 0, conflictCount: 0, lastError };
  }
}

/** How many changes would be lost if this stock were removed from the phone. */
export async function unsentCount() {
  const { db } = await requireDatabase();
  const row = await db.get<{ count: number }>("SELECT COUNT(*) as count FROM sync_queue");
  return asNumber(row?.count);
}

function notify() {
  for (const listener of listeners) listener();
}
