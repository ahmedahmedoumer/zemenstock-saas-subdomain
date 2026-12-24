export type SyncStatus =
  | "local"
  | "pending"
  | "syncing"
  | "synced"
  | "failed"
  | "conflict";

export type ConfirmationState = "local" | "server";

export type OperationType = "create" | "update" | "delete" | "transaction";

export type EntityType =
  | "product"
  | "category"
  | "unit"
  | "warehouse"
  | "person"
  | "sale"
  | "purchase"
  | "payment"
  | "sale_return"
  | "purchase_return"
  | "stock_transfer"
  | "stock_adjustment"
  | "stock_withdrawal"
  | "bank"
  | "settings";

export type SyncQueueItem = {
  id: string;
  entityType: EntityType;
  entityId: string;
  operationType: OperationType;
  tenantId: string;
  payload: string;
  createdAt: string;
  retryCount: number;
  status: SyncStatus;
  dependsOn: string | null;
  lastError: string | null;
  idempotencyKey: string;
  priority: number;
};

export type SyncConflict = {
  id: string;
  tenantId: string;
  entityType: EntityType;
  entityId: string;
  operationId: string;
  code: string;
  message: string;
  details: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type SyncSnapshot = {
  online: boolean;
  syncing: boolean;
  lastSyncedAt: string | null;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  progress: { done: number; total: number } | null;
  lastError: string | null;
};

export const SYNC_PRIORITY: Record<EntityType, number> = {
  warehouse: 10,
  unit: 11,
  category: 12,
  person: 13,
  bank: 14,
  settings: 15,
  product: 20,
  purchase: 30,
  sale: 40,
  stock_adjustment: 50,
  stock_withdrawal: 51,
  stock_transfer: 52,
  payment: 60,
  sale_return: 70,
  purchase_return: 71,
};
