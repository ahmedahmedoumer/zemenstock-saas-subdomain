import type { ListFilterParams, NamedRecord, ReturnSource } from "@/lib/api";
import { asNumber, asText, nowIso, requireDatabase } from "@/lib/offline/context";
import type { SqlRow } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { applyMovement } from "@/lib/offline/ledger";
import { nextReference, round2 } from "@/lib/offline/money";
import { enqueueOperation } from "@/lib/offline/queue";
import { getTrade } from "@/lib/offline/trade-store";
import { readCompanySettings } from "@/lib/offline/catalog-store";

export async function listAdjustments(params?: ListFilterParams): Promise<NamedRecord[]> {
  const { db, session } = await requireDatabase();
  const rows = await db.all<SqlRow>("SELECT * FROM stock_adjustments WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at DESC", [
    session.tenantId,
  ]);
  const items = await db.all<SqlRow>("SELECT * FROM stock_adjustment_items WHERE tenant_id = ?", [session.tenantId]);
  const warehouses = await db.all<SqlRow>("SELECT id, name FROM warehouses WHERE tenant_id = ?", [session.tenantId]);
  return rows
    .filter((row) => matches(row, params, "warehouse_id", "created_at"))
    .map((row) => {
      const own = items.filter((item) => String(item.adjustment_id) === String(row.id));
      const added = round2(own.filter((item) => asNumber(item.difference) > 0).reduce((sum, item) => sum + asNumber(item.difference), 0));
      const reduced = round2(own.filter((item) => asNumber(item.difference) < 0).reduce((sum, item) => sum + Math.abs(asNumber(item.difference)), 0));
      return {
        id: String(row.id),
        reference: String(row.reference),
        warehouseId: String(row.warehouse_id),
        warehouseName: warehouses.find((warehouse) => String(warehouse.id) === String(row.warehouse_id))?.name?.toString() ?? "Unknown",
        added,
        reduced,
        date: asText(row.date) || String(row.created_at).slice(0, 10),
        createdAt: String(row.created_at),
      };
    });
}

export async function createLocalAdjustment(body: {
  warehouseId: string;
  date?: string | null;
  notes?: string | null;
  lines: { productId: string; actualQty: number }[];
  kind?: "adjustment" | "withdrawal";
}) {
  const { db, session } = await requireDatabase();
  const warehouse = await db.get<SqlRow>("SELECT * FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [
    body.warehouseId,
    body.warehouseId,
  ]);
  if (!warehouse) throw new Error("Choose a warehouse");
  const prepared = [];
  for (const line of body.lines) {
    const product = await db.get<SqlRow>("SELECT * FROM products WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [line.productId, line.productId]);
    if (!product) throw new Error("Choose a product");
    const actualQty = round2(Number(line.actualQty));
    if (!Number.isFinite(actualQty) || actualQty < 0) throw new Error(`Counted quantity for ${product.name} must be zero or greater`);
    const balance = await db.get<{ qty: number }>(
      "SELECT qty FROM inventory_balances WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?",
      [session.tenantId, String(product.id), String(warehouse.id)],
    );
    const systemQty = round2(Number(balance?.qty ?? 0));
    prepared.push({ productId: String(product.id), systemQty, actualQty, difference: round2(actualQty - systemQty) });
  }
  const changed = prepared.filter((line) => Math.abs(line.difference) > 0.001);
  if (!changed.length) throw new Error("Change at least one quantity so stock matches the count");
  const existing = await db.all<{ reference: string }>("SELECT reference FROM stock_adjustments WHERE tenant_id = ?", [session.tenantId]);
  const id = uuidv7();
  const stamped = nowIso();
  const prefix = body.kind === "withdrawal" ? "WD" : "AD";
  await db.transaction(async () => {
    for (const line of changed) {
      await applyMovement(db, {
        tenantId: session.tenantId,
        warehouseId: String(warehouse.id),
        lines: [{ productId: line.productId, qty: Math.abs(line.difference) }],
        direction: line.difference > 0 ? 1 : -1,
        reason: body.kind === "withdrawal" ? "withdrawal" : "adjustment",
        sourceType: body.kind === "withdrawal" ? "stock_withdrawal" : "stock_adjustment",
        sourceId: id,
        confirmation: "local",
        allowNegative: false,
      });
    }
    await db.run(
      `INSERT INTO stock_adjustments (
        id, tenant_id, server_id, reference, warehouse_id, notes, kind, date, created_at, updated_at, created_by_id, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        id,
        session.tenantId,
        nextReference(existing, prefix),
        String(warehouse.id),
        body.notes ?? null,
        body.kind ?? "adjustment",
        body.date ?? stamped.slice(0, 10),
        stamped,
        stamped,
        session.userId,
      ],
    );
    for (const line of changed) {
      await db.run(
        `INSERT INTO stock_adjustment_items (id, tenant_id, adjustment_id, product_id, system_qty, actual_qty, difference)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [uuidv7(), session.tenantId, id, line.productId, line.systemQty, line.actualQty, line.difference],
      );
    }
    await enqueueOperation(db, {
      entityType: body.kind === "withdrawal" ? "stock_withdrawal" : "stock_adjustment",
      entityId: id,
      operationType: "transaction",
      tenantId: session.tenantId,
      payload: { ...body, clientId: id },
      dependsOn: [String(warehouse.id), ...changed.map((line) => line.productId)],
    });
  });
  return (await listAdjustments()).find((row) => row.id === id)!;
}

export async function createWithdrawal(body: { warehouseId: string; productId: string; qty: number; notes?: string | null }) {
  const { db, session } = await requireDatabase();
  const balance = await db.get<{ qty: number }>(
    "SELECT qty FROM inventory_balances WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?",
    [session.tenantId, body.productId, body.warehouseId],
  );
  const current = round2(Number(balance?.qty ?? 0));
  const qty = round2(Number(body.qty));
  if (!Number.isFinite(qty) || qty <= 0) throw new Error("Enter a quantity greater than zero");
  return createLocalAdjustment({
    warehouseId: body.warehouseId,
    notes: body.notes ?? "Withdrawal",
    kind: "withdrawal",
    lines: [{ productId: body.productId, actualQty: round2(current - qty) }],
  });
}

export async function listTransfers(params?: ListFilterParams): Promise<NamedRecord[]> {
  const { db, session } = await requireDatabase();
  const rows = await db.all<SqlRow>("SELECT * FROM stock_transfers WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at DESC", [
    session.tenantId,
  ]);
  const warehouses = await db.all<SqlRow>("SELECT id, name FROM warehouses WHERE tenant_id = ?", [session.tenantId]);
  return rows
    .filter((row) => {
      if (params?.warehouseId && String(row.from_warehouse_id) !== params.warehouseId && String(row.to_warehouse_id) !== params.warehouseId) return false;
      if (params?.status && String(row.status) !== params.status) return false;
      const day = String(row.created_at).slice(0, 10);
      if (params?.from && day < params.from) return false;
      if (params?.to && day > params.to) return false;
      return true;
    })
    .map((row) => ({
      id: String(row.id),
      reference: String(row.reference),
      fromWarehouseId: String(row.from_warehouse_id),
      toWarehouseId: String(row.to_warehouse_id),
      fromWarehouseName: warehouses.find((warehouse) => String(warehouse.id) === String(row.from_warehouse_id))?.name?.toString() ?? "Unknown",
      toWarehouseName: warehouses.find((warehouse) => String(warehouse.id) === String(row.to_warehouse_id))?.name?.toString() ?? "Unknown",
      status: String(row.status),
      date: asText(row.date) || String(row.created_at).slice(0, 10),
      createdAt: String(row.created_at),
    }));
}

export async function createLocalTransfer(body: {
  fromWarehouseId: string;
  toWarehouseId: string;
  receiverId: string;
  date?: string | null;
  notes?: string | null;
  discount?: number;
  orderTax?: number;
  shipping?: number;
  lines: { productId: string; qty: number; unitCost?: number; discount?: number; tax?: number }[];
}) {
  const { db, session } = await requireDatabase();
  if (body.fromWarehouseId === body.toWarehouseId) throw new Error("Choose two different warehouses");
  const from = await db.get<SqlRow>("SELECT * FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [body.fromWarehouseId, body.fromWarehouseId]);
  const to = await db.get<SqlRow>("SELECT * FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [body.toWarehouseId, body.toWarehouseId]);
  if (!from || !to) throw new Error("Choose the source and destination warehouses");
  if (!body.lines.length) throw new Error("Add at least one product");
  const existing = await db.all<{ reference: string }>("SELECT reference FROM stock_transfers WHERE tenant_id = ?", [session.tenantId]);
  const id = uuidv7();
  const stamped = nowIso();
  await db.transaction(async () => {
    await db.run(
      `INSERT INTO stock_transfers (
        id, tenant_id, server_id, reference, from_warehouse_id, to_warehouse_id, receiver_id, status, notes, discount, order_tax, shipping,
        date, created_at, updated_at, created_by_id, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        id,
        session.tenantId,
        nextReference(existing, "TR"),
        String(from.id),
        String(to.id),
        body.receiverId,
        body.notes ?? null,
        round2(Number(body.discount) || 0),
        round2(Number(body.orderTax) || 0),
        round2(Number(body.shipping) || 0),
        body.date ?? stamped.slice(0, 10),
        stamped,
        stamped,
        session.userId,
      ],
    );
    for (const line of body.lines) {
      const qty = round2(Number(line.qty));
      if (!Number.isFinite(qty) || qty <= 0) throw new Error("Enter a quantity greater than zero");
      await db.run(
        `INSERT INTO stock_transfer_items (id, tenant_id, transfer_id, product_id, qty, unit_cost, discount, tax)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [uuidv7(), session.tenantId, id, line.productId, qty, line.unitCost ?? null, round2(Number(line.discount) || 0), round2(Number(line.tax) || 0)],
      );
    }
    await enqueueOperation(db, {
      entityType: "stock_transfer",
      entityId: id,
      operationType: "transaction",
      tenantId: session.tenantId,
      payload: { ...body, clientId: id },
      dependsOn: [String(from.id), String(to.id), body.receiverId, ...body.lines.map((line) => line.productId)],
    });
  });
  return (await listTransfers()).find((row) => row.id === id)!;
}

export async function listReturns(kind: "sale" | "purchase"): Promise<NamedRecord[]> {
  const { db, session } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    "SELECT * FROM stock_returns WHERE tenant_id = ? AND kind = ? AND deleted_at IS NULL ORDER BY created_at DESC",
    [session.tenantId, kind],
  );
  const warehouses = await db.all<SqlRow>("SELECT id, name FROM warehouses WHERE tenant_id = ?", [session.tenantId]);
  const people = await db.all<SqlRow>("SELECT id, name FROM people WHERE tenant_id = ?", [session.tenantId]);
  return rows.map((row) => ({
    id: String(row.id),
    reference: String(row.reference),
    partyId: String(row.party_id),
    partyName: people.find((person) => String(person.id) === String(row.party_id))?.name?.toString() ?? "Unknown",
    warehouseId: String(row.warehouse_id),
    warehouseName: warehouses.find((warehouse) => String(warehouse.id) === String(row.warehouse_id))?.name?.toString() ?? "Unknown",
    paymentStatus: String(row.payment_status) as NamedRecord["paymentStatus"],
    grandTotal: 0,
    date: String(row.created_at).slice(0, 10),
    createdAt: String(row.created_at),
  }));
}

export async function returnSource(kind: "sale" | "purchase", sourceId: string): Promise<ReturnSource> {
  const trade = await getTrade(kind, sourceId);
  const { db, session } = await requireDatabase();
  const returnedRows = await db.all<SqlRow>(
    `SELECT i.product_id as product_id, SUM(i.qty) as qty
     FROM stock_return_items i JOIN stock_returns r ON r.id = i.return_id
     WHERE r.tenant_id = ? AND r.kind = ? AND r.source_id = ? AND r.deleted_at IS NULL
     GROUP BY i.product_id`,
    [session.tenantId, kind, trade.id],
  );
  const returned = new Map(returnedRows.map((row) => [String(row.product_id), asNumber(row.qty)]));
  return {
    id: trade.id,
    reference: trade.reference,
    partyName: trade.partyName,
    warehouseId: trade.warehouseId ?? "",
    warehouseName: trade.warehouseName,
    lines: trade.lines.map((line) => {
      const returnedQty = returned.get(line.productId) ?? 0;
      return {
        productId: line.productId,
        productName: line.productName,
        productCode: line.productCode ?? "",
        soldQty: line.qty,
        returnedQty,
        availableQty: round2(line.qty - returnedQty),
        unitPrice: line.unitPrice,
      };
    }),
  };
}

export async function createLocalReturn(kind: "sale" | "purchase", body: { sourceId: string; notes?: string | null; lines: { productId: string; qty: number }[] }) {
  const { db, session } = await requireDatabase();
  const source = await returnSource(kind, body.sourceId);
  const trade = await getTrade(kind, body.sourceId);
  const settings = await readCompanySettings();
  const fulfilled =
    kind === "sale"
      ? !trade.fulfillmentStatus || trade.fulfillmentStatus === "delivered" || trade.fulfillmentStatus === "completed"
      : !trade.fulfillmentStatus || trade.fulfillmentStatus === "received";
  if (!fulfilled) throw new Error(kind === "sale" ? "This sale is not completed yet" : "This purchase is not received yet");
  const priced: { productId: string; qty: number; unitPrice: number }[] = [];
  for (const line of body.lines) {
    const sourceLine = source.lines.find((item) => item.productId === line.productId);
    if (!sourceLine) throw new Error("Choose a product from this document");
    const qty = round2(Number(line.qty));
    if (!Number.isFinite(qty) || qty <= 0) continue;
    if (qty - sourceLine.availableQty > 0.001) throw new Error(`${sourceLine.productName} cannot be returned above ${sourceLine.availableQty.toFixed(2)}`);
    priced.push({ productId: line.productId, qty, unitPrice: sourceLine.unitPrice });
  }
  if (!priced.length) throw new Error("Set a return quantity on at least one product");
  const existing = await db.all<{ reference: string }>("SELECT reference FROM stock_returns WHERE tenant_id = ? AND kind = ?", [session.tenantId, kind]);
  const id = uuidv7();
  const stamped = nowIso();
  await db.transaction(async () => {
    await applyMovement(db, {
      tenantId: session.tenantId,
      warehouseId: source.warehouseId,
      lines: priced.map((line) => ({ productId: line.productId, qty: line.qty })),
      direction: kind === "sale" ? 1 : -1,
      reason: `${kind}-return`,
      sourceType: kind === "sale" ? "sale_return" : "purchase_return",
      sourceId: id,
      confirmation: "local",
      allowNegative: kind === "purchase" ? settings.allowNegativeSale : true,
    });
    await db.run(
      `INSERT INTO stock_returns (
        id, tenant_id, server_id, kind, reference, source_id, source_reference, party_id, warehouse_id, discount, payment_status, paid_amount,
        notes, created_at, updated_at, created_by_id, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, 'pending', 0, ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        id,
        session.tenantId,
        kind,
        nextReference(existing, kind === "sale" ? "SR" : "PRT"),
        trade.id,
        trade.reference,
        trade.partyId ?? "",
        source.warehouseId,
        body.notes ?? null,
        stamped,
        stamped,
        session.userId,
      ],
    );
    for (const line of priced) {
      await db.run(
        `INSERT INTO stock_return_items (id, tenant_id, return_id, product_id, qty, unit_price, discount) VALUES (?, ?, ?, ?, ?, ?, 0)`,
        [uuidv7(), session.tenantId, id, line.productId, line.qty, line.unitPrice],
      );
    }
    await enqueueOperation(db, {
      entityType: kind === "sale" ? "sale_return" : "purchase_return",
      entityId: id,
      operationType: "transaction",
      tenantId: session.tenantId,
      payload: { ...body, sourceId: trade.id, clientId: id },
      dependsOn: [trade.id],
    });
  });
  return (await listReturns(kind)).find((row) => row.id === id)!;
}

function matches(row: SqlRow, params: ListFilterParams | undefined, warehouseKey: string, dateKey: string) {
  if (!params) return true;
  if (params.warehouseId && String(row[warehouseKey]) !== params.warehouseId) return false;
  const day = String(row[dateKey]).slice(0, 10);
  if (params.from && day < params.from) return false;
  if (params.to && day > params.to) return false;
  return true;
}
