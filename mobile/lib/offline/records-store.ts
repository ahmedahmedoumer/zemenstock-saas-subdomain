import type { ListFilterParams, NamedRecord, ReturnSource } from "@/lib/api";
import { readCompanySettings } from "@/lib/offline/catalog-store";
import { asNumber, asText, dayOf, nowIso, requireDatabase } from "@/lib/offline/context";
import type { OfflineDatabase, SqlRow } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { applyMovement } from "@/lib/offline/ledger";
import { round2 } from "@/lib/offline/money";
import { enqueueOperation } from "@/lib/offline/queue";
import { nextReference } from "@/lib/offline/references";
import { getTrade } from "@/lib/offline/trade-store";

export async function listAdjustments(params?: ListFilterParams): Promise<NamedRecord[]> {
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    `SELECT d.*, w.name as warehouse_name, l.added as added, l.reduced as reduced
     FROM stock_adjustments d LEFT JOIN warehouses w ON w.id = d.warehouse_id
     LEFT JOIN (SELECT adjustment_id, SUM(MAX(difference, 0)) as added, SUM(MAX(-difference, 0)) as reduced
                FROM stock_adjustment_items GROUP BY adjustment_id) l ON l.adjustment_id = d.id
     WHERE d.tenant_id = ? AND d.deleted_at IS NULL ORDER BY d.created_at DESC`,
    [db.slug],
  );
  return rows
    .filter((row) => inRange(row, params) && (!params?.warehouseId || row.warehouse_id === params.warehouseId))
    .map((row) => ({
      id: String(row.id),
      reference: String(row.reference),
      warehouseId: String(row.warehouse_id),
      warehouseName: asText(row.warehouse_name) ?? "Unknown",
      added: round2(asNumber(row.added)),
      reduced: round2(asNumber(row.reduced)),
      date: documentDay(row),
      createdAt: String(row.created_at),
    }));
}

type AdjustmentInput = {
  warehouseId: string;
  date?: string | null;
  notes?: string | null;
  lines: { productId: string; actualQty: number }[];
};

export async function createLocalAdjustment(body: AdjustmentInput) {
  const { db, session } = await requireDatabase();
  const id = uuidv7();
  await db.transaction(async (tx) => {
    const warehouse = await findWarehouse(tx, body.warehouseId);
    if (!warehouse) throw new Error("Choose a warehouse");
    const changed = [];
    for (const line of body.lines) {
      const product = await findProduct(tx, line.productId);
      if (!product) throw new Error("Choose a product");
      const actualQty = round2(Number(line.actualQty));
      if (!Number.isFinite(Number(line.actualQty)) || actualQty < 0) throw new Error(`Counted quantity for ${product.name} must be zero or greater`);
      const balance = await tx.get<{ qty: number }>(
        "SELECT qty FROM inventory_balances WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?",
        [tx.slug, product.id, warehouse.id],
      );
      const systemQty = round2(Number(balance?.qty ?? 0));
      const difference = round2(actualQty - systemQty);
      if (Math.abs(difference) > 0.001) changed.push({ productId: product.id, systemQty, actualQty, difference });
    }
    if (!changed.length) throw new Error("Change at least one quantity so stock matches the count");
    const operationId = uuidv7();
    const stamped = nowIso();
    for (const line of changed) {
      await applyMovement(tx, {
        operationId,
        warehouseId: warehouse.id,
        lines: [{ productId: line.productId, qty: Math.abs(line.difference) }],
        direction: line.difference > 0 ? 1 : -1,
        reason: "adjustment",
        // A count is what is really there, so it always wins.
        allowNegative: true,
      });
    }
    await tx.run(
      `INSERT INTO stock_adjustments (
        id, tenant_id, server_id, reference, warehouse_id, notes, kind, date, created_at, updated_at, created_by_id, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, 'adjustment', ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        id,
        tx.slug,
        await nextReference(tx, "stock_adjustments", "AD"),
        warehouse.id,
        body.notes ?? null,
        body.date ?? dayOf(stamped),
        stamped,
        stamped,
        session.userId,
      ],
    );
    for (const line of changed) {
      await tx.run(
        `INSERT INTO stock_adjustment_items (id, tenant_id, adjustment_id, product_id, system_qty, actual_qty, difference)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [uuidv7(), tx.slug, id, line.productId, line.systemQty, line.actualQty, line.difference],
      );
    }
    await enqueueOperation(tx, {
      id: operationId,
      entityType: "stock_adjustment",
      entityId: id,
      operationType: "create",
      payload: { ...body, clientId: id },
      dependsOn: [warehouse.id, ...changed.map((line) => line.productId)],
    });
  });
  return (await listAdjustments()).find((row) => row.id === id)!;
}

export async function listTransfers(params?: ListFilterParams): Promise<NamedRecord[]> {
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    `SELECT d.*, a.name as from_name, b.name as to_name FROM stock_transfers d
     LEFT JOIN warehouses a ON a.id = d.from_warehouse_id LEFT JOIN warehouses b ON b.id = d.to_warehouse_id
     WHERE d.tenant_id = ? AND d.deleted_at IS NULL ORDER BY d.created_at DESC`,
    [db.slug],
  );
  return rows
    .filter(
      (row) =>
        inRange(row, params) &&
        (!params?.warehouseId || row.from_warehouse_id === params.warehouseId || row.to_warehouse_id === params.warehouseId) &&
        (!params?.status || row.status === params.status),
    )
    .map((row) => ({
      id: String(row.id),
      reference: String(row.reference),
      fromWarehouseId: String(row.from_warehouse_id),
      toWarehouseId: String(row.to_warehouse_id),
      fromWarehouseName: asText(row.from_name) ?? "Unknown",
      toWarehouseName: asText(row.to_name) ?? "Unknown",
      status: String(row.status),
      date: documentDay(row),
      createdAt: String(row.created_at),
    }));
}

type TransferInput = {
  fromWarehouseId: string;
  toWarehouseId: string;
  receiverId: string;
  date?: string | null;
  notes?: string | null;
  discount?: number;
  orderTax?: number;
  shipping?: number;
  lines: { productId: string; qty: number; unitCost?: number; discount?: number; tax?: number }[];
};

/** The stock moves when someone approves the transfer on the server, so the counts here stay as they are. */
export async function createLocalTransfer(body: TransferInput) {
  const { db, session } = await requireDatabase();
  if (body.fromWarehouseId === body.toWarehouseId) throw new Error("Choose two different warehouses");
  if (!body.lines.length) throw new Error("Add at least one product");
  const id = uuidv7();
  await db.transaction(async (tx) => {
    const from = await findWarehouse(tx, body.fromWarehouseId);
    const to = await findWarehouse(tx, body.toWarehouseId);
    if (!from || !to) throw new Error("Choose the source and destination warehouses");
    const stamped = nowIso();
    await tx.run(
      `INSERT INTO stock_transfers (
        id, tenant_id, server_id, reference, from_warehouse_id, to_warehouse_id, receiver_id, status, notes, discount, order_tax, shipping,
        date, created_at, updated_at, created_by_id, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        id,
        tx.slug,
        await nextReference(tx, "stock_transfers", "TR"),
        from.id,
        to.id,
        body.receiverId,
        body.notes ?? null,
        round2(Number(body.discount) || 0),
        round2(Number(body.orderTax) || 0),
        round2(Number(body.shipping) || 0),
        body.date ?? dayOf(stamped),
        stamped,
        stamped,
        session.userId,
      ],
    );
    for (const line of body.lines) {
      const qty = round2(Number(line.qty));
      if (!Number.isFinite(qty) || qty <= 0) throw new Error("Enter a quantity greater than zero");
      if (!(await findProduct(tx, line.productId))) throw new Error("Choose a product");
      await tx.run(
        `INSERT INTO stock_transfer_items (id, tenant_id, transfer_id, product_id, qty, unit_cost, discount, tax)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [uuidv7(), tx.slug, id, line.productId, qty, line.unitCost ?? null, round2(Number(line.discount) || 0), round2(Number(line.tax) || 0)],
      );
    }
    await enqueueOperation(tx, {
      id: uuidv7(),
      entityType: "stock_transfer",
      entityId: id,
      operationType: "create",
      payload: { ...body, clientId: id },
      dependsOn: [from.id, to.id, body.receiverId, ...body.lines.map((line) => line.productId)],
    });
  });
  return (await listTransfers()).find((row) => row.id === id)!;
}

export async function listReturns(kind: "sale" | "purchase"): Promise<NamedRecord[]> {
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    `SELECT d.*, p.name as party_name, w.name as warehouse_name,
            (SELECT SUM(ROUND(i.qty * i.unit_price - i.discount, 2)) FROM stock_return_items i WHERE i.return_id = d.id) as total
     FROM stock_returns d LEFT JOIN people p ON p.id = d.party_id LEFT JOIN warehouses w ON w.id = d.warehouse_id
     WHERE d.tenant_id = ? AND d.kind = ? AND d.deleted_at IS NULL ORDER BY d.created_at DESC`,
    [db.slug, kind],
  );
  return rows.map((row) => ({
    id: String(row.id),
    reference: String(row.reference),
    partyId: String(row.party_id),
    partyName: asText(row.party_name) ?? "Unknown",
    warehouseId: String(row.warehouse_id),
    warehouseName: asText(row.warehouse_name) ?? "Unknown",
    paymentStatus: String(row.payment_status) as NamedRecord["paymentStatus"],
    grandTotal: round2(asNumber(row.total) - asNumber(row.discount)),
    date: dayOf(String(row.created_at)),
    createdAt: String(row.created_at),
  }));
}

export async function returnSource(kind: "sale" | "purchase", sourceId: string): Promise<ReturnSource> {
  const trade = await getTrade(kind, sourceId);
  const { db } = await requireDatabase();
  const returnedRows = await db.all<SqlRow>(
    `SELECT i.product_id as product_id, SUM(i.qty) as qty
     FROM stock_return_items i JOIN stock_returns r ON r.id = i.return_id
     WHERE r.tenant_id = ? AND r.kind = ? AND r.source_id = ? AND r.deleted_at IS NULL
     GROUP BY i.product_id`,
    [db.slug, kind, trade.id],
  );
  const returned = new Map(returnedRows.map((row) => [String(row.product_id), asNumber(row.qty)]));
  // What was really paid for each product, with its tax and its share of the document's discount.
  const products = new Map<string, { name: string; code: string; qty: number; net: number }>();
  for (const line of trade.lines) {
    const product = products.get(line.productId) ?? { name: line.productName, code: line.productCode ?? "", qty: 0, net: 0 };
    product.qty = round2(product.qty + line.qty);
    product.net = round2(product.net + (line.lineTotal ?? 0));
    products.set(line.productId, product);
  }
  const subtotal = round2([...products.values()].reduce((sum, product) => sum + product.net, 0));
  const weight = subtotal > 0 ? trade.grandTotal / subtotal : 1;
  return {
    id: trade.id,
    reference: trade.reference,
    partyName: trade.partyName,
    warehouseId: trade.warehouseId ?? "",
    warehouseName: trade.warehouseName,
    lines: [...products].map(([productId, product]) => {
      const returnedQty = returned.get(productId) ?? 0;
      return {
        productId,
        productName: product.name,
        productCode: product.code,
        soldQty: product.qty,
        returnedQty,
        availableQty: round2(product.qty - returnedQty),
        unitPrice: product.qty > 0 ? round2((product.net / product.qty) * weight) : 0,
      };
    }),
  };
}

export async function createLocalReturn(kind: "sale" | "purchase", body: { sourceId: string; notes?: string | null; lines: { productId: string; qty: number }[] }) {
  const { db, session } = await requireDatabase();
  const settings = await readCompanySettings();
  const type = kind === "sale" ? "sale_return" : "purchase_return";
  const id = uuidv7();
  await db.transaction(async (tx) => {
    const trade = await getTrade(kind, body.sourceId);
    const source = await returnSource(kind, trade.id);
    const arrived = kind === "sale" ? ["delivered", "completed"] : ["received"];
    if (trade.fulfillmentStatus && !arrived.includes(trade.fulfillmentStatus)) {
      throw new Error(kind === "sale" ? "This sale is not completed yet" : "This purchase is not received yet");
    }
    const priced: { productId: string; qty: number; unitPrice: number }[] = [];
    for (const line of body.lines) {
      const sourceLine = source.lines.find((item) => item.productId === line.productId);
      if (!sourceLine) throw new Error("Choose a product from this document");
      const qty = round2(Number(line.qty));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      if (qty - sourceLine.availableQty > 0.001) {
        throw new Error(`${sourceLine.productName} cannot be returned above ${sourceLine.availableQty.toFixed(2)}`);
      }
      priced.push({ productId: line.productId, qty, unitPrice: sourceLine.unitPrice });
    }
    if (!priced.length) throw new Error("Set a return quantity on at least one product");
    const operationId = uuidv7();
    const stamped = nowIso();
    await applyMovement(tx, {
      operationId,
      warehouseId: source.warehouseId,
      lines: priced,
      direction: kind === "sale" ? 1 : -1,
      reason: type,
      allowNegative: kind === "sale" || settings.allowNegativeSale === true,
    });
    await tx.run(
      `INSERT INTO stock_returns (
        id, tenant_id, server_id, kind, reference, source_id, source_reference, party_id, warehouse_id, discount, payment_status, paid_amount,
        notes, created_at, updated_at, created_by_id, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, 'pending', 0, ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        id,
        tx.slug,
        kind,
        await nextReference(tx, "stock_returns", kind === "sale" ? "SR" : "PRT"),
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
      await tx.run(
        "INSERT INTO stock_return_items (id, tenant_id, return_id, product_id, qty, unit_price, discount) VALUES (?, ?, ?, ?, ?, ?, 0)",
        [uuidv7(), tx.slug, id, line.productId, line.qty, line.unitPrice],
      );
    }
    await enqueueOperation(tx, {
      id: operationId,
      entityType: type,
      entityId: id,
      operationType: "create",
      payload: { ...body, sourceId: trade.id, clientId: id },
      dependsOn: [trade.id, ...priced.map((line) => line.productId)],
      documentId: trade.id,
    });
  });
  return (await listReturns(kind)).find((row) => row.id === id)!;
}

function findWarehouse(db: OfflineDatabase, id: string) {
  return db.get<{ id: string }>("SELECT id FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
}

function findProduct(db: OfflineDatabase, id: string) {
  return db.get<{ id: string; name: string }>("SELECT id, name FROM products WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
}

function documentDay(row: SqlRow) {
  return asText(row.date) || dayOf(String(row.created_at));
}

function inRange(row: SqlRow, params: ListFilterParams | undefined) {
  const day = documentDay(row);
  return (!params?.from || day >= params.from) && (!params?.to || day <= params.to);
}
