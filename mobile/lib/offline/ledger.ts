import { uuidv7 } from "@/lib/offline/ids";
import { nowIso } from "@/lib/offline/context";
import { round2 } from "@/lib/offline/money";
import type { OfflineDatabase } from "@/lib/offline/db";

/**
 * A balance is the server's last count plus what this phone changed and has not had confirmed.
 * Each unconfirmed change is a row in stock_movements, held by the operation that will send it.
 */
export type StockLine = { productId: string; qty: number };

async function ensureBalance(db: OfflineDatabase, productId: string, warehouseId: string) {
  await db.run(
    `INSERT OR IGNORE INTO inventory_balances (id, tenant_id, product_id, warehouse_id, qty, confirmed_qty, stock_alert, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, NULL, ?)`,
    [uuidv7(), db.slug, productId, warehouseId, nowIso()],
  );
}

export async function applyMovement(
  db: OfflineDatabase,
  input: {
    operationId: string;
    warehouseId: string;
    lines: StockLine[];
    direction: 1 | -1;
    reason: string;
    allowNegative: boolean;
  },
) {
  const totals = new Map<string, number>();
  for (const line of input.lines) totals.set(line.productId, round2((totals.get(line.productId) ?? 0) + line.qty));
  const stamped = nowIso();
  for (const [productId, qty] of totals) {
    await ensureBalance(db, productId, input.warehouseId);
    if (input.direction < 0 && !input.allowNegative) {
      const held = await db.get<{ qty: number; name: string | null }>(
        `SELECT b.qty as qty, p.name as name FROM inventory_balances b LEFT JOIN products p ON p.id = b.product_id
         WHERE b.tenant_id = ? AND b.product_id = ? AND b.warehouse_id = ?`,
        [db.slug, productId, input.warehouseId],
      );
      if (Number(held?.qty ?? 0) + 0.0001 < qty) {
        throw new Error(`${held?.name ?? "This product"} does not have enough stock in this warehouse`);
      }
    }
    const delta = round2(qty * input.direction);
    await db.run(
      "UPDATE inventory_balances SET qty = ROUND(qty + ?, 2), updated_at = ? WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?",
      [delta, stamped, db.slug, productId, input.warehouseId],
    );
    await db.run(
      `INSERT INTO stock_movements (id, tenant_id, product_id, warehouse_id, qty, reason, source_type, source_id, confirmation, created_at, operation_id)
       VALUES (?, ?, ?, ?, ?, ?, '', '', 'local', ?, ?)`,
      [uuidv7(), db.slug, productId, input.warehouseId, delta, input.reason, stamped, input.operationId],
    );
  }
}

/** The server has the change now, so it is part of the confirmed count. */
export function confirmMovements(db: OfflineDatabase, operationId: string) {
  return settleMovements(db, operationId, "confirmed_qty = ROUND(confirmed_qty + ?, 2)");
}

/** The change will never be sent, so the stock it moved goes back. */
export function undoMovements(db: OfflineDatabase, operationId: string) {
  return settleMovements(db, operationId, "qty = ROUND(qty - ?, 2)");
}

async function settleMovements(db: OfflineDatabase, operationId: string, change: string) {
  const rows = await db.all<{ product_id: string; warehouse_id: string; qty: number }>(
    "SELECT product_id, warehouse_id, qty FROM stock_movements WHERE operation_id = ?",
    [operationId],
  );
  for (const row of rows) {
    await db.run(`UPDATE inventory_balances SET ${change}, updated_at = ? WHERE tenant_id = ? AND product_id = ? AND warehouse_id = ?`, [
      Number(row.qty),
      nowIso(),
      db.slug,
      row.product_id,
      row.warehouse_id,
    ]);
  }
  await db.run("DELETE FROM stock_movements WHERE operation_id = ?", [operationId]);
}

export async function setConfirmedBalance(db: OfflineDatabase, productId: string, warehouseId: string, confirmedQty: number, stockAlert: number | null) {
  await db.run(
    `INSERT INTO inventory_balances (id, tenant_id, product_id, warehouse_id, qty, confirmed_qty, stock_alert, updated_at)
     VALUES (?1, ?2, ?3, ?4, ROUND(?5 + (SELECT COALESCE(SUM(qty), 0) FROM stock_movements WHERE tenant_id = ?2 AND product_id = ?3 AND warehouse_id = ?4), 2), ?5, ?6, ?7)
     ON CONFLICT (tenant_id, product_id, warehouse_id) DO UPDATE
     SET qty = excluded.qty, confirmed_qty = excluded.confirmed_qty, stock_alert = excluded.stock_alert, updated_at = excluded.updated_at`,
    [uuidv7(), db.slug, productId, warehouseId, confirmedQty, stockAlert, nowIso()],
  );
}
