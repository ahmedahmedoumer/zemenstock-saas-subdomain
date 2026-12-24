import { requireDatabase } from "@/lib/offline/context";
import type { SqlRow } from "@/lib/offline/db";
import type { EntityType, OperationType, SyncStatus } from "@/lib/offline/types";

export type UnsyncedRecord = {
  id: string;
  entityType: EntityType;
  entityId: string;
  operationType: OperationType;
  status: SyncStatus;
  createdAt: string;
  lastError: string | null;
  /** Why the server refused it, for a change in conflict. */
  code: string | null;
  title: string;
  detail: string;
  href: string | null;
};

const ENTITY_LABEL: Record<string, string> = {
  product: "Product",
  warehouse: "Warehouse",
  person: "Person",
  sale: "Sale",
  purchase: "Purchase",
  payment: "Payment",
  sale_return: "Sale return",
  purchase_return: "Purchase return",
  stock_transfer: "Transfer",
  stock_adjustment: "Adjustment",
  stock_withdrawal: "Withdrawal",
  bank: "Bank",
  expense: "Expense",
  expense_category: "Expense category",
  settings: "Settings",
};

export async function listUnsyncedRecords(): Promise<UnsyncedRecord[]> {
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    `SELECT q.*, c.code as code FROM sync_queue q LEFT JOIN sync_conflicts c ON c.operation_id = q.id
     ORDER BY q.status <> 'conflict', q.rowid DESC`,
  );
  const records: UnsyncedRecord[] = [];
  for (const row of rows) {
    const entityType = String(row.entity_type) as EntityType;
    const entityId = String(row.entity_id);
    const payload = parsePayload(row.payload);
    const labeled = await labelRecord(entityType, entityId, payload);
    records.push({
      id: String(row.id),
      entityType,
      entityId,
      operationType: String(row.operation_type) as OperationType,
      status: String(row.status) as SyncStatus,
      createdAt: String(row.created_at),
      lastError: row.last_error == null ? null : String(row.last_error),
      code: row.code == null ? null : String(row.code),
      title: labeled.title,
      detail: labeled.detail,
      href: labeled.href,
    });
  }
  return records;
}

async function labelRecord(entityType: EntityType, entityId: string, payload: Record<string, unknown>) {
  const { db } = await requireDatabase();
  const fallback = String(payload.reference ?? payload.name ?? payload.code ?? entityId);
  if (entityType === "sale") {
    const row = await db.get<SqlRow>("SELECT reference FROM sales WHERE id = ? OR server_id = ?", [entityId, entityId]);
    const reference = row ? String(row.reference) : fallback;
    return { title: reference, detail: "Sale", href: `/sales/${entityId}` };
  }
  if (entityType === "purchase") {
    const row = await db.get<SqlRow>("SELECT reference FROM purchases WHERE id = ? OR server_id = ?", [entityId, entityId]);
    const reference = row ? String(row.reference) : fallback;
    return { title: reference, detail: "Purchase", href: `/purchases/${entityId}` };
  }
  if (entityType === "product") {
    const row = await db.get<SqlRow>("SELECT name, code FROM products WHERE id = ? OR server_id = ?", [entityId, entityId]);
    return {
      title: row ? String(row.name) : fallback,
      detail: row ? `Product · ${String(row.code)}` : "Product",
      href: `/products/${entityId}`,
    };
  }
  if (entityType === "person") {
    const row = await db.get<SqlRow>("SELECT name, role FROM people WHERE id = ? OR server_id = ?", [entityId, entityId]);
    return { title: row ? String(row.name) : fallback, detail: row ? String(row.role) : "Person", href: "/more/people" };
  }
  if (entityType === "warehouse") {
    const row = await db.get<SqlRow>("SELECT name FROM warehouses WHERE id = ? OR server_id = ?", [entityId, entityId]);
    return { title: row ? String(row.name) : fallback, detail: "Warehouse", href: null };
  }
  if (entityType === "payment") {
    const row = await db.get<SqlRow>("SELECT reference, party_name, amount, source, source_id FROM payments WHERE id = ? OR server_id = ?", [
      entityId,
      entityId,
    ]);
    const source = row ? String(row.source) : String(payload.kind ?? "sale");
    const sourceId = row ? String(row.source_id) : String(payload.documentId ?? "");
    return {
      title: row ? String(row.reference) : fallback,
      detail: row ? `Payment · ${String(row.party_name)}` : "Payment",
      href: sourceId ? (source === "purchase" ? `/purchases/${sourceId}` : `/sales/${sourceId}`) : null,
    };
  }
  if (entityType === "stock_adjustment" || entityType === "stock_withdrawal") {
    const row = await db.get<SqlRow>("SELECT reference FROM stock_adjustments WHERE id = ? OR server_id = ?", [entityId, entityId]);
    return {
      title: row ? String(row.reference) : fallback,
      detail: entityType === "stock_withdrawal" ? "Withdrawal" : "Adjustment",
      href: `/more/records/adjustments/${entityId}`,
    };
  }
  if (entityType === "stock_transfer") {
    const row = await db.get<SqlRow>("SELECT reference FROM stock_transfers WHERE id = ? OR server_id = ?", [entityId, entityId]);
    return { title: row ? String(row.reference) : fallback, detail: "Transfer", href: `/more/records/transfers/${entityId}` };
  }
  if (entityType === "sale_return" || entityType === "purchase_return") {
    const row = await db.get<SqlRow>("SELECT reference FROM stock_returns WHERE id = ? OR server_id = ?", [entityId, entityId]);
    return {
      title: row ? String(row.reference) : fallback,
      detail: entityType === "sale_return" ? "Sale return" : "Purchase return",
      href: `/more/records/${entityType === "sale_return" ? "sale-returns" : "purchase-returns"}/${entityId}`,
    };
  }
  if (entityType === "bank") {
    const row = await db.get<SqlRow>("SELECT name FROM banks WHERE id = ? OR server_id = ?", [entityId, entityId]);
    return { title: row ? String(row.name) : fallback, detail: "Bank", href: "/more/records/accounting" };
  }
  if (entityType === "expense" || entityType === "expense_category") {
    const row = await db.get<SqlRow>(
      entityType === "expense" ? "SELECT reference as title FROM expenses WHERE id = ?" : "SELECT name as title FROM expense_categories WHERE id = ?",
      [entityId],
    );
    return { title: row ? String(row.title) : fallback, detail: ENTITY_LABEL[entityType], href: "/expenses" };
  }
  return { title: fallback, detail: ENTITY_LABEL[entityType] ?? entityType, href: entityType === "settings" ? "/settings" : null };
}

function parsePayload(value: unknown) {
  if (typeof value !== "string" || !value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
