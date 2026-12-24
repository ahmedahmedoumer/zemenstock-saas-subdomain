import { asNumber, nowIso } from "@/lib/offline/context";
import type { OfflineDatabase, SqlRow } from "@/lib/offline/db";
import { upsertCatalogFromServer } from "@/lib/offline/catalog-store";
import { confirmMovements, setConfirmedBalance } from "@/lib/offline/ledger";
import { rememberServerId } from "@/lib/offline/map";
import type { PullPage } from "@/lib/offline/remote";
import { uuidv7 } from "@/lib/offline/ids";

export async function applyPullPage(db: OfflineDatabase, tenantId: string, page: PullPage) {
  if (page.snapshot) {
    await upsertCatalogFromServer(db, tenantId, page.snapshot);
    await applyDocuments(db, tenantId, page.snapshot);
  }
  for (const change of page.changes) {
    if (change.operation === "delete") {
      await applyDelete(db, change.entityType, change.entityId);
      continue;
    }
    if (change.record && typeof change.record === "object") {
      await applyUpsert(db, tenantId, change.entityType, change.record as Record<string, unknown>);
    }
  }
}

async function applyDocuments(db: OfflineDatabase, tenantId: string, snapshot: Record<string, unknown>) {
  for (const sale of asArray(snapshot.sales)) await upsertTrade(db, tenantId, "sale", sale);
  for (const purchase of asArray(snapshot.purchases)) await upsertTrade(db, tenantId, "purchase", purchase);
  for (const payment of asArray(snapshot.payments)) await upsertPayment(db, tenantId, payment);
  for (const adjustment of asArray(snapshot.adjustments)) await upsertAdjustment(db, tenantId, adjustment);
  for (const transfer of asArray(snapshot.transfers)) await upsertTransfer(db, tenantId, transfer);
  for (const item of asArray(snapshot.saleReturns)) await upsertReturn(db, tenantId, "sale", item);
  for (const item of asArray(snapshot.purchaseReturns)) await upsertReturn(db, tenantId, "purchase", item);
}

async function applyUpsert(db: OfflineDatabase, tenantId: string, entityType: string, record: Record<string, unknown>) {
  if (entityType === "warehouse" || entityType === "product" || entityType === "person" || entityType === "unit" || entityType === "bank" || entityType === "settings" || entityType === "stock") {
    await upsertCatalogFromServer(db, tenantId, wrap(entityType, record));
    return;
  }
  if (entityType === "sale") await upsertTrade(db, tenantId, "sale", record);
  if (entityType === "purchase") await upsertTrade(db, tenantId, "purchase", record);
  if (entityType === "payment") await upsertPayment(db, tenantId, record);
  if (entityType === "stock_adjustment") await upsertAdjustment(db, tenantId, record);
  if (entityType === "stock_transfer") await upsertTransfer(db, tenantId, record);
  if (entityType === "sale_return") await upsertReturn(db, tenantId, "sale", record);
  if (entityType === "purchase_return") await upsertReturn(db, tenantId, "purchase", record);
}

async function applyDelete(db: OfflineDatabase, entityType: string, entityId: string) {
  const table = tableOf(entityType);
  if (!table) return;
  const current = await db.get<SqlRow>(`SELECT sync_status FROM ${table} WHERE id = ? OR server_id = ?`, [entityId, entityId]);
  if (current?.sync_status && current.sync_status !== "synced") return;
  await db.run(`UPDATE ${table} SET deleted_at = ? WHERE id = ? OR server_id = ?`, [nowIso(), entityId, entityId]);
}

async function upsertTrade(db: OfflineDatabase, tenantId: string, kind: "sale" | "purchase", record: Record<string, unknown>) {
  const serverId = String(record.id);
  const existing = await db.get<SqlRow>(
    `SELECT * FROM ${kind === "sale" ? "sales" : "purchases"} WHERE server_id = ? OR id = ?`,
    [serverId, serverId],
  );
  if (existing && existing.sync_status !== "synced" && existing.confirmation === "local") return;
  const id = existing?.id ? String(existing.id) : serverId;
  const table = kind === "sale" ? "sales" : "purchases";
  const itemTable = kind === "sale" ? "sale_items" : "purchase_items";
  const fk = kind === "sale" ? "sale_id" : "purchase_id";
  const stamped = nowIso();
  await db.run(
    `INSERT OR REPLACE INTO ${table} (
      id, tenant_id, server_id, reference, party_id, warehouse_id, discount, payment_status, payment_method, bank_id, paid_amount,
      fulfillment_status, notes, date, created_at, updated_at, created_by_id, sync_status, confirmation, version, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', 'server', 1, NULL)`,
    [
      id,
      tenantId,
      serverId,
      String(record.reference ?? ""),
      String(record.partyId ?? ""),
      String(record.warehouseId ?? ""),
      asNumber(record.discount),
      String(record.paymentStatus ?? "pending"),
      record.paymentMethod == null ? null : String(record.paymentMethod),
      record.bankId == null ? null : String(record.bankId),
      asNumber(record.paidAmount),
      String(record.fulfillmentStatus ?? (kind === "sale" ? "completed" : "received")),
      record.notes == null ? null : String(record.notes),
      record.date == null ? null : String(record.date),
      String(record.createdAt ?? stamped),
      stamped,
      record.createdById == null ? null : String(record.createdById),
    ],
  );
  await db.run(`DELETE FROM ${itemTable} WHERE ${fk} = ?`, [id]);
  const lines = Array.isArray(record.lines) ? (record.lines as Record<string, unknown>[]) : [];
  for (const [index, line] of lines.entries()) {
    await db.run(
      `INSERT INTO ${itemTable} (id, tenant_id, ${fk}, product_id, qty, unit, unit_price, discount, tax, tax_type, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuidv7(),
        tenantId,
        id,
        String(line.productId ?? ""),
        asNumber(line.qty),
        line.unit == null ? null : String(line.unit),
        asNumber(line.unitPrice),
        asNumber(line.discount),
        asNumber(line.tax),
        line.taxType === "inclusive" ? "inclusive" : "exclusive",
        index,
      ],
    );
  }
  await rememberServerId(db, tenantId, kind, id, serverId);
}

async function upsertPayment(db: OfflineDatabase, tenantId: string, record: Record<string, unknown>) {
  const serverId = String(record.id);
  const existing = await db.get<SqlRow>("SELECT * FROM payments WHERE server_id = ? OR id = ?", [serverId, serverId]);
  if (existing && existing.sync_status !== "synced" && existing.confirmation === "local") return;
  const id = existing?.id ? String(existing.id) : serverId;
  const stamped = nowIso();
  await db.run(
    `INSERT OR REPLACE INTO payments (
      id, tenant_id, server_id, source, source_id, reference, party_name, method, bank_id, payslip_url, direction, amount, warehouse_id,
      created_at, updated_at, created_by_id, sync_status, confirmation, version, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', 'server', 1, NULL)`,
    [
      id,
      tenantId,
      serverId,
      String(record.source ?? "sale"),
      String(record.sourceId ?? ""),
      String(record.reference ?? ""),
      String(record.partyName ?? ""),
      record.method === "bank" ? "bank" : "cash",
      record.bankId == null ? null : String(record.bankId),
      record.payslipUrl == null ? null : String(record.payslipUrl),
      record.direction === "out" ? "out" : "in",
      asNumber(record.amount),
      record.warehouseId == null ? null : String(record.warehouseId),
      String(record.createdAt ?? stamped),
      stamped,
      record.createdById == null ? null : String(record.createdById),
    ],
  );
}

async function upsertAdjustment(db: OfflineDatabase, tenantId: string, record: Record<string, unknown>) {
  const serverId = String(record.id);
  const existing = await db.get<SqlRow>("SELECT * FROM stock_adjustments WHERE server_id = ? OR id = ?", [serverId, serverId]);
  if (existing && existing.confirmation === "local" && existing.sync_status !== "synced") return;
  const id = existing?.id ? String(existing.id) : serverId;
  const stamped = nowIso();
  await db.run(
    `INSERT OR REPLACE INTO stock_adjustments (
      id, tenant_id, server_id, reference, warehouse_id, notes, kind, date, created_at, updated_at, created_by_id, sync_status, confirmation, version, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'adjustment', ?, ?, ?, ?, 'synced', 'server', 1, NULL)`,
    [
      id,
      tenantId,
      serverId,
      String(record.reference ?? ""),
      String(record.warehouseId ?? ""),
      record.notes == null ? null : String(record.notes),
      record.date == null ? null : String(record.date),
      String(record.createdAt ?? stamped),
      stamped,
      record.createdById == null ? null : String(record.createdById),
    ],
  );
  await confirmMovements(db, tenantId, "stock_adjustment", id);
}

async function upsertTransfer(db: OfflineDatabase, tenantId: string, record: Record<string, unknown>) {
  const serverId = String(record.id);
  const existing = await db.get<SqlRow>("SELECT * FROM stock_transfers WHERE server_id = ? OR id = ?", [serverId, serverId]);
  if (existing && existing.confirmation === "local" && existing.sync_status !== "synced") return;
  const id = existing?.id ? String(existing.id) : serverId;
  const stamped = nowIso();
  await db.run(
    `INSERT OR REPLACE INTO stock_transfers (
      id, tenant_id, server_id, reference, from_warehouse_id, to_warehouse_id, receiver_id, status, notes, discount, order_tax, shipping,
      date, created_at, updated_at, created_by_id, sync_status, confirmation, version, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', 'server', 1, NULL)`,
    [
      id,
      tenantId,
      serverId,
      String(record.reference ?? ""),
      String(record.fromWarehouseId ?? ""),
      String(record.toWarehouseId ?? ""),
      record.receiverId == null ? null : String(record.receiverId),
      String(record.status ?? "pending"),
      record.notes == null ? null : String(record.notes),
      asNumber(record.discount),
      asNumber(record.orderTax),
      asNumber(record.shipping),
      record.date == null ? null : String(record.date),
      String(record.createdAt ?? stamped),
      stamped,
      record.createdById == null ? null : String(record.createdById),
    ],
  );
}

async function upsertReturn(db: OfflineDatabase, tenantId: string, kind: "sale" | "purchase", record: Record<string, unknown>) {
  const serverId = String(record.id);
  const existing = await db.get<SqlRow>("SELECT * FROM stock_returns WHERE server_id = ? OR id = ?", [serverId, serverId]);
  if (existing && existing.confirmation === "local" && existing.sync_status !== "synced") return;
  const id = existing?.id ? String(existing.id) : serverId;
  const stamped = nowIso();
  await db.run(
    `INSERT OR REPLACE INTO stock_returns (
      id, tenant_id, server_id, kind, reference, source_id, source_reference, party_id, warehouse_id, discount, payment_status, paid_amount,
      notes, created_at, updated_at, created_by_id, sync_status, confirmation, version, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', 'server', 1, NULL)`,
    [
      id,
      tenantId,
      serverId,
      kind,
      String(record.reference ?? ""),
      String(record.sourceId ?? ""),
      String(record.sourceReference ?? ""),
      String(record.partyId ?? ""),
      String(record.warehouseId ?? ""),
      asNumber(record.discount),
      String(record.paymentStatus ?? "pending"),
      asNumber(record.paidAmount),
      record.notes == null ? null : String(record.notes),
      String(record.createdAt ?? stamped),
      stamped,
      record.createdById == null ? null : String(record.createdById),
    ],
  );
}

export async function markSynced(
  db: OfflineDatabase,
  tenantId: string,
  entityType: string,
  localId: string,
  serverId: string | null | undefined,
  record?: unknown,
) {
  const table = tableOf(entityType === "payment" ? "payment" : entityType);
  if (table) {
    await db.run(`UPDATE ${table} SET server_id = COALESCE(?, server_id), sync_status = 'synced', confirmation = 'server', updated_at = ? WHERE id = ?`, [
      serverId ?? null,
      nowIso(),
      localId,
    ]);
  }
  if (serverId) await rememberServerId(db, tenantId, entityType, localId, serverId);
  if (entityType === "sale" || entityType === "purchase" || entityType === "stock_adjustment" || entityType === "sale_return" || entityType === "purchase_return") {
    await confirmMovements(db, tenantId, entityType === "sale_return" ? "sale_return" : entityType === "purchase_return" ? "purchase_return" : entityType, localId);
  }
  if (record && typeof record === "object" && (entityType === "sale" || entityType === "purchase")) {
    const trade = record as Record<string, unknown>;
    if (trade.reference) {
      await db.run(`UPDATE ${entityType === "sale" ? "sales" : "purchases"} SET reference = ? WHERE id = ?`, [String(trade.reference), localId]);
    }
  }
  if (entityType === "product" && record && typeof record === "object") {
    const product = record as Record<string, unknown>;
    const stocks = Array.isArray(product.stocks) ? (product.stocks as Record<string, unknown>[]) : [];
    for (const stock of stocks) {
      await setConfirmedBalance(db, tenantId, localId, String(stock.warehouseId), asNumber(stock.qty), stock.stockAlert == null ? null : asNumber(stock.stockAlert));
    }
  }
}

function wrap(entityType: string, record: Record<string, unknown>) {
  if (entityType === "warehouse") return { warehouses: [record] };
  if (entityType === "product" || entityType === "stock") return { products: [record] };
  if (entityType === "person") return { people: [record] };
  if (entityType === "unit") return { units: [record] };
  if (entityType === "bank") return { banks: [record] };
  if (entityType === "settings") return { settings: record };
  return {};
}

function tableOf(entityType: string) {
  switch (entityType) {
    case "product":
      return "products";
    case "warehouse":
      return "warehouses";
    case "person":
      return "people";
    case "sale":
      return "sales";
    case "purchase":
      return "purchases";
    case "bank":
      return "banks";
    case "stock_transfer":
      return "stock_transfers";
    case "stock_adjustment":
    case "stock_withdrawal":
      return "stock_adjustments";
    case "sale_return":
    case "purchase_return":
      return "stock_returns";
    case "payment":
      return "payments";
    default:
      return null;
  }
}

function asArray(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}
