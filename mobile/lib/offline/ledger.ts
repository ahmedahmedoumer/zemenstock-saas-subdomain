import { uuidv7 } from "@/lib/offline/ids";
import { nowIso } from "@/lib/offline/context";
import { round2 } from "@/lib/offline/money";
import type { OfflineDatabase } from "@/lib/offline/db";
import type { ConfirmationState } from "@/lib/offline/types";

export type StockLine = { productId: string; qty: number };

export async function ensureBalance(db: OfflineDatabase, tenantId: string, productId: string, warehouseId: string) {
  const existing = await db.get<{ id: string }>(
    "SELECT id FROM inventory_balances WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?",
    [tenantId, productId, warehouseId],
  );
  if (existing) return existing.id;
  const id = uuidv7();
  await db.run(
    `INSERT INTO inventory_balances (id, tenant_id, product_id, warehouse_id, qty, confirmed_qty, stock_alert, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, NULL, ?)`,
    [id, tenantId, productId, warehouseId, nowIso()],
  );
  return id;
}

export async function applyMovement(
  db: OfflineDatabase,
  input: {
    tenantId: string;
    warehouseId: string;
    lines: StockLine[];
    direction: 1 | -1;
    reason: string;
    sourceType: string;
    sourceId: string;
    confirmation: ConfirmationState;
    allowNegative: boolean;
  },
) {
  const totals = new Map<string, number>();
  for (const line of input.lines) {
    totals.set(line.productId, round2((totals.get(line.productId) ?? 0) + line.qty));
  }
  for (const [productId, qty] of totals) {
    await ensureBalance(db, input.tenantId, productId, input.warehouseId);
    const balance = await db.get<{ qty: number }>(
      "SELECT qty FROM inventory_balances WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?",
      [input.tenantId, productId, input.warehouseId],
    );
    const available = Number(balance?.qty ?? 0);
    if (input.direction < 0 && !input.allowNegative && available + 0.0001 < qty) {
      const product = await db.get<{ name: string }>("SELECT name FROM products WHERE id = ? OR server_id = ?", [productId, productId]);
      throw new Error(`${product?.name ?? "This product"} does not have enough stock in this warehouse`);
    }
  }
  const stamped = nowIso();
  for (const [productId, qty] of totals) {
    const delta = round2(qty * input.direction);
    await db.run(
      `UPDATE inventory_balances
       SET qty = qty + ?, confirmed_qty = confirmed_qty + ?, updated_at = ?
       WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?`,
      [delta, input.confirmation === "server" ? delta : 0, stamped, input.tenantId, productId, input.warehouseId],
    );
    await db.run(
      `INSERT INTO stock_movements (id, tenant_id, product_id, warehouse_id, qty, reason, source_type, source_id, confirmation, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv7(), input.tenantId, productId, input.warehouseId, delta, input.reason, input.sourceType, input.sourceId, input.confirmation, stamped],
    );
    await db.run("UPDATE products SET updated_at = ? WHERE id = ? OR server_id = ?", [stamped, productId, productId]);
  }
}

export async function reverseMovements(db: OfflineDatabase, tenantId: string, sourceType: string, sourceId: string, allowNegative: boolean) {
  const rows = await db.all<{ product_id: string; warehouse_id: string; qty: number }>(
    "SELECT product_id, warehouse_id, qty FROM stock_movements WHERE tenant_id = ? AND source_type = ? AND source_id = ?",
    [tenantId, sourceType, sourceId],
  );
  const grouped = new Map<string, StockLine[]>();
  for (const row of rows) {
    const key = row.warehouse_id;
    const list = grouped.get(key) ?? [];
    list.push({ productId: row.product_id, qty: -Number(row.qty) });
    grouped.set(key, list);
  }
  for (const [warehouseId, lines] of grouped) {
    await applyMovement(db, {
      tenantId,
      warehouseId,
      lines: lines.map((line) => ({ productId: line.productId, qty: Math.abs(line.qty) })),
      direction: lines[0] && rows.find((row) => row.warehouse_id === warehouseId && Number(row.qty) < 0) ? 1 : -1,
      reason: "reversal",
      sourceType: `${sourceType}:reversal`,
      sourceId,
      confirmation: "local",
      allowNegative,
    });
  }
  await db.run("DELETE FROM stock_movements WHERE tenant_id = ? AND source_type = ? AND source_id = ?", [tenantId, sourceType, sourceId]);
}

export async function confirmMovements(db: OfflineDatabase, tenantId: string, sourceType: string, sourceId: string) {
  const rows = await db.all<{ product_id: string; warehouse_id: string; qty: number }>(
    "SELECT product_id, warehouse_id, qty FROM stock_movements WHERE tenant_id = ? AND source_type = ? AND source_id = ? AND confirmation = 'local'",
    [tenantId, sourceType, sourceId],
  );
  for (const row of rows) {
    await db.run(
      `UPDATE inventory_balances SET confirmed_qty = confirmed_qty + ?, updated_at = ?
       WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?`,
      [Number(row.qty), nowIso(), tenantId, row.product_id, row.warehouse_id],
    );
  }
  await db.run(
    "UPDATE stock_movements SET confirmation = 'server' WHERE tenant_id = ? AND source_type = ? AND source_id = ?",
    [tenantId, sourceType, sourceId],
  );
}

export async function setConfirmedBalance(
  db: OfflineDatabase,
  tenantId: string,
  productId: string,
  warehouseId: string,
  confirmedQty: number,
  stockAlert: number | null,
) {
  await ensureBalance(db, tenantId, productId, warehouseId);
  const pending = await db.get<{ delta: number }>(
    `SELECT COALESCE(SUM(qty), 0) as delta FROM stock_movements
     WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ? AND confirmation = 'local'`,
    [tenantId, productId, warehouseId],
  );
  const qty = round2(confirmedQty + Number(pending?.delta ?? 0));
  await db.run(
    `UPDATE inventory_balances SET qty = ?, confirmed_qty = ?, stock_alert = ?, updated_at = ?
     WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?`,
    [qty, confirmedQty, stockAlert, nowIso(), tenantId, productId, warehouseId],
  );
}
