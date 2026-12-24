import { request } from "@/lib/http";
import type { SyncQueueItem } from "@/lib/offline/types";

export type PushResult = {
  operationId: string;
  status: "synced" | "failed" | "conflict";
  serverId?: string | null;
  record?: unknown;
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
  snapshot?: Record<string, unknown>;
};

export function pushOperations(body: {
  deviceId: string;
  operations: {
    id: string;
    entityType: string;
    entityId: string;
    operationType: string;
    payload: unknown;
    idempotencyKey: string;
  }[];
}) {
  return request<{ results: PushResult[] }>("/sync/push", { method: "POST", body: JSON.stringify(body) });
}

export function pullChanges(cursor: string | null, limit = 200) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  return request<PullPage>(`/sync/pull?${params.toString()}`);
}

export function toPushOperation(item: SyncQueueItem, payload: unknown) {
  return {
    id: item.id,
    entityType: item.entityType,
    entityId: item.entityId,
    operationType: item.operationType,
    payload,
    idempotencyKey: item.idempotencyKey,
  };
}
