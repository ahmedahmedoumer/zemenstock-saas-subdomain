import { request } from "@/lib/http";
import type { SqlRow } from "@/lib/offline/db";
import { parseJson } from "@/lib/offline/context";

export type ServerRecord = Record<string, unknown>;

export type PushResult = {
  operationId: string;
  status: "synced" | "failed" | "conflict";
  serverId?: string | null;
  record?: unknown;
  /** The payments the change made, which replace the ones the phone guessed. */
  payments?: ServerRecord[];
  message?: string | null;
  code?: string | null;
  details?: unknown;
};

export type PullPage = {
  cursor: string;
  hasMore: boolean;
  changes: {
    entityType: string;
    entityId: string;
    operation: "upsert" | "delete";
    record?: unknown;
  }[];
  snapshot?: ServerRecord;
};

/** Longer than a screen waits, because a first sync brings the whole stock. */
const SYNC_TIMEOUT_MS = 60_000;

export function pushOperations(deviceId: string, rows: SqlRow[]) {
  const operations = rows.map((row) => ({
    id: String(row.id),
    idempotencyKey: String(row.idempotency_key),
    entityType: String(row.entity_type),
    entityId: String(row.entity_id),
    operationType: String(row.operation_type),
    // A sale made offline yesterday belongs to yesterday, whenever it is sent.
    madeAt: String(row.created_at),
    // The server knows the ids this phone made up, so they go as they are.
    payload: parseJson<unknown>(row.payload, {}),
  }));
  return request<{ results: PushResult[] }>("/sync/push", { method: "POST", body: JSON.stringify({ deviceId, operations }) }, SYNC_TIMEOUT_MS);
}

export function pullChanges(cursor: string | null, limit = 200) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  return request<PullPage>(`/sync/pull?${params.toString()}`, undefined, SYNC_TIMEOUT_MS);
}
