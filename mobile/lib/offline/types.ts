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
  | "expense"
  | "expense_category"
  | "settings";

export type SyncQueueItem = {
  id: string;
  entityType: EntityType;
  entityId: string;
  operationType: OperationType;
  status: SyncStatus;
  /** Records this change mentions, which the server must have first. */
  dependsOn: string[];
  /** The sale or purchase a payment or return belongs to. */
  documentId: string | null;
  userId: string | null;
  retryCount: number;
  nextAttemptAt: string | null;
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
  /** The server no longer accepts this login, so nothing syncs until the person signs in again. */
  signedOut: boolean;
  /** Goes up when a sync brings something new, so screens read again only then. */
  revision: number;
};
