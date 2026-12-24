import type { Bank, LedgerTransaction, PaymentStatus, Trade, TradeInput, TradeLine } from "@/lib/api";
import { readCompanySettings } from "@/lib/offline/catalog-store";
import { asNumber, asText, dayOf, groupRows, nowIso, requireDatabase, type LocalSession } from "@/lib/offline/context";
import type { OfflineDatabase, SqlRow, SqlValue } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { applyMovement } from "@/lib/offline/ledger";
import { payableAmount, resolveLineTax, round2, taxTypeOf } from "@/lib/offline/money";
import { assertNotWaitedOn, enqueueOperation, forgetUnsent } from "@/lib/offline/queue";
import { nextReference } from "@/lib/offline/references";

export type Kind = "sale" | "purchase";

const TABLES = {
  sale: { documents: "sales", items: "sale_items", key: "sale_id", prefix: "SL", role: "customer", missing: "Sale not found" },
  purchase: { documents: "purchases", items: "purchase_items", key: "purchase_id", prefix: "PR", role: "supplier", missing: "Purchase not found" },
} as const;

type TradePayment = { amount: number; paymentMethod: "cash" | "bank"; bankId?: string | null; payslipUrl?: string | null };

/** The day a document counts for. */
export const DOCUMENT_DAY = "COALESCE(NULLIF(d.date, ''), DATE(d.created_at, '+3 hours'))";

function movesStock(kind: Kind, status: unknown) {
  if (kind === "purchase") return !status || status === "received";
  return !status || status === "completed" || status === "delivered";
}

export async function listTrades(kind: Kind, range?: { from: string; to: string; warehouseId?: string }): Promise<Trade[]> {
  if (!range) return readTrades(kind, "", []);
  const warehouse = range.warehouseId ? " AND d.warehouse_id = ?" : "";
  return readTrades(kind, ` AND ${DOCUMENT_DAY} BETWEEN ? AND ?${warehouse}`, [
    range.from,
    range.to,
    ...(range.warehouseId ? [range.warehouseId] : []),
  ]);
}

export async function getTrade(kind: Kind, id: string): Promise<Trade> {
  const [trade] = await readTrades(kind, " AND (d.id = ? OR d.server_id = ?)", [id, id]);
  if (!trade) throw new Error(TABLES[kind].missing);
  return trade;
}

async function readTrades(kind: Kind, filter: string, params: SqlValue[]): Promise<Trade[]> {
  const { db } = await requireDatabase();
  const { documents, items, key } = TABLES[kind];
  const where = `d.tenant_id = ? AND d.deleted_at IS NULL${filter}`;
  const [rows, lines] = await Promise.all([
    db.all<SqlRow>(
      `SELECT d.*, p.name as party_name, w.name as warehouse_name,
              EXISTS (SELECT 1 FROM stock_returns r WHERE r.source_id = d.id AND r.kind = '${kind}' AND r.deleted_at IS NULL) as returned
       FROM ${documents} d LEFT JOIN people p ON p.id = d.party_id LEFT JOIN warehouses w ON w.id = d.warehouse_id
       WHERE ${where} ORDER BY d.created_at DESC`,
      [db.slug, ...params],
    ),
    db.all<SqlRow>(
      `SELECT i.*, p.name as product_name, p.code as product_code
       FROM ${items} i JOIN ${documents} d ON d.id = i.${key} LEFT JOIN products p ON p.id = i.product_id
       WHERE ${where} ORDER BY i.sort_order ASC`,
      [db.slug, ...params],
    ),
  ]);
  const linesOf = groupRows(lines, key);
  return rows.map((row) => toTrade(row, linesOf.get(String(row.id)) ?? []));
}

export async function saveTrade(kind: Kind, body: TradeInput, editingId?: string): Promise<Trade> {
  const { db, session } = await requireDatabase();
  const settings = await readCompanySettings();
  const charges = settings.taxDiscountEnabled !== false;
  const { role } = TABLES[kind];
  const party = await db.get<SqlRow>("SELECT id, name FROM people WHERE (id = ? OR server_id = ?) AND role = ? AND deleted_at IS NULL", [
    body.partyId,
    body.partyId,
    role,
  ]);
  if (!party) throw new Error(kind === "sale" ? "Choose a customer" : "Choose a supplier");
  const warehouse = await db.get<SqlRow>("SELECT id FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [
    body.warehouseId,
    body.warehouseId,
  ]);
  if (!warehouse) throw new Error("Choose a warehouse");
  const lines = parseLines(kind, body.lines, await productsOf(db, body.lines), charges);
  const subtotal = round2(lines.reduce((sum, line) => sum + line.payable, 0));
  const discount = charges ? round2(Number(body.discount ?? 0)) : 0;
  if (!(discount >= 0)) throw new Error("Discount must be zero or greater");
  if (discount > subtotal) throw new Error("Discount cannot be more than the total");
  const grandTotal = round2(subtotal - discount);
  const saved: SavedTrade = {
    partyId: String(party.id),
    partyName: String(party.name),
    warehouseId: String(warehouse.id),
    discount,
    grandTotal,
    lines,
    fulfillment: body.fulfillmentStatus?.trim() || (kind === "sale" ? "completed" : "received"),
    allowNegative: kind === "sale" && settings.allowNegativeSale === true,
  };
  const id = await db.transaction((tx) => (editingId ? editTrade(tx, kind, editingId, body, saved) : addTrade(tx, session, kind, body, saved)));
  return getTrade(kind, id);
}

type SavedTrade = {
  partyId: string;
  partyName: string;
  warehouseId: string;
  discount: number;
  grandTotal: number;
  lines: ReturnType<typeof parseLines>;
  fulfillment: string;
  allowNegative: boolean;
};

async function addTrade(db: OfflineDatabase, session: LocalSession, kind: Kind, body: TradeInput, saved: SavedTrade) {
  const { documents, prefix } = TABLES[kind];
  const payment = resolvePayment(body, saved.grandTotal);
  const id = uuidv7();
  const operationId = uuidv7();
  const stamped = nowIso();
  const reference = await nextReference(db, documents, prefix);
  if (movesStock(kind, saved.fulfillment)) await moveLines(db, kind, operationId, saved.warehouseId, saved.lines, "take", saved.allowNegative);
  await db.run(
    `INSERT INTO ${documents} (
      id, tenant_id, server_id, reference, party_id, warehouse_id, discount, payment_status, payment_method, bank_id, paid_amount,
      fulfillment_status, notes, date, created_at, updated_at, created_by_id, sync_status, confirmation, version
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1)`,
    [
      id,
      db.slug,
      reference,
      saved.partyId,
      saved.warehouseId,
      saved.discount,
      payment.status,
      payment.method,
      payment.bankId,
      payment.paidAmount,
      saved.fulfillment,
      body.notes ?? null,
      body.date,
      stamped,
      stamped,
      session.userId,
    ],
  );
  await insertItems(db, kind, id, saved.lines);
  for (const leg of payment.legs) {
    await insertPayment(db, session, {
      operationId,
      source: kind,
      sourceId: id,
      reference,
      partyName: saved.partyName,
      method: leg.method,
      bankId: leg.bankId,
      payslipUrl: leg.payslipUrl,
      direction: kind === "sale" ? "in" : "out",
      amount: leg.amount,
      warehouseId: saved.warehouseId,
    });
  }
  await enqueueOperation(db, {
    id: operationId,
    entityType: kind,
    entityId: id,
    operationType: "create",
    payload: { ...body, clientId: id },
    dependsOn: needs(body, saved),
  });
  return id;
}

async function editTrade(db: OfflineDatabase, kind: Kind, editingId: string, body: TradeInput, saved: SavedTrade) {
  const { documents, items, key } = TABLES[kind];
  const current = await findTrade(db, kind, editingId);
  const id = String(current.id);
  const paidAmount = asNumber(current.paid_amount);
  if (paidAmount - saved.grandTotal > 0.001) throw new Error("The new total is less than the amount already paid");
  const paymentStatus: PaymentStatus = paidAmount <= 0 ? "pending" : paidAmount + 0.001 >= saved.grandTotal ? "paid" : "partial";
  const before = await db.all<SqlRow>(`SELECT * FROM ${items} WHERE ${key} = ? ORDER BY sort_order ASC`, [id]);
  const operationId = uuidv7();
  if (movesStock(kind, current.fulfillment_status)) {
    await moveLines(db, kind, operationId, String(current.warehouse_id), itemLines(before), "give back", true);
  }
  if (movesStock(kind, saved.fulfillment)) {
    await moveLines(db, kind, operationId, saved.warehouseId, saved.lines, "take", saved.allowNegative);
  }
  await db.run(
    `UPDATE ${documents} SET party_id = ?, warehouse_id = ?, discount = ?, payment_status = ?, fulfillment_status = ?, notes = ?, date = ?,
      updated_at = ?, sync_status = 'pending', confirmation = 'local', version = version + 1 WHERE id = ?`,
    [saved.partyId, saved.warehouseId, saved.discount, paymentStatus, saved.fulfillment, body.notes ?? null, body.date, nowIso(), id],
  );
  await db.run(`DELETE FROM ${items} WHERE ${key} = ?`, [id]);
  await insertItems(db, kind, id, saved.lines);
  await enqueueOperation(db, {
    id: operationId,
    entityType: kind,
    entityId: id,
    operationType: "update",
    payload: {
      ...body,
      id,
      // What the edit started from, so the server can tell this change from someone else's.
      base: {
        partyId: current.party_id,
        warehouseId: current.warehouse_id,
        discount: current.discount,
        fulfillmentStatus: current.fulfillment_status,
        notes: current.notes,
        date: current.date,
        lines: before.map((item) => ({
          productId: item.product_id,
          qty: item.qty,
          unitPrice: item.unit_price,
          discount: item.discount,
          tax: item.tax,
          taxType: item.tax_type,
        })),
      },
    },
    dependsOn: needs(body, saved),
  });
  return id;
}

/** Everything the server must have before this document. A payment's bank may be new as well. */
function needs(body: TradeInput, saved: SavedTrade) {
  return [
    saved.partyId,
    saved.warehouseId,
    body.bankId,
    ...(body.payments ?? []).map((payment) => payment.bankId),
    ...saved.lines.map((line) => line.productId),
  ];
}

export async function deleteTrade(kind: Kind, id: string) {
  const { db } = await requireDatabase();
  const { documents, items, key } = TABLES[kind];
  await db.transaction(async (tx) => {
    const current = await findTrade(tx, kind, id);
    const localId = String(current.id);
    if (await tx.get("SELECT id FROM stock_returns WHERE source_id = ? AND deleted_at IS NULL", [localId])) {
      throw new Error(
        kind === "sale" ? "This sale has a return. Delete the return first." : "This purchase has a return. Delete the return first.",
      );
    }
    if (await forgetUnsent(tx, localId)) {
      await tx.run(`DELETE FROM ${items} WHERE ${key} = ?`, [localId]);
      return;
    }
    const operationId = uuidv7();
    if (movesStock(kind, current.fulfillment_status)) {
      const lines = await tx.all<SqlRow>(`SELECT * FROM ${items} WHERE ${key} = ?`, [localId]);
      await moveLines(tx, kind, operationId, String(current.warehouse_id), itemLines(lines), "give back", true);
    }
    await tx.run(`UPDATE ${documents} SET deleted_at = ?, sync_status = 'pending' WHERE id = ?`, [nowIso(), localId]);
    await tx.run("UPDATE payments SET deleted_at = ? WHERE source = ? AND source_id = ?", [nowIso(), kind, localId]);
    await enqueueOperation(tx, { id: operationId, entityType: kind, entityId: localId, operationType: "delete", payload: { id: localId } });
  });
  return { deleted: true };
}

export async function addTradePayment(kind: Kind, id: string, body: TradePayment) {
  const { db, session } = await requireDatabase();
  const localId = await db.transaction(async (tx) => {
    // Read inside the transaction, so two quick taps cannot both pay the same amount due.
    const trade = await getTrade(kind, id);
    if (trade.due <= 0.001) throw new Error("This document is already paid");
    const amount = round2(Number(body.amount));
    if (!Number.isFinite(amount) || amount <= 0 || amount - trade.due > 0.001) {
      throw new Error("Payment must be more than zero and no more than the amount due");
    }
    if (body.paymentMethod === "bank" && !body.bankId) throw new Error("Choose a bank");
    const paidAmount = round2(trade.paidAmount + amount);
    await tx.run(
      `UPDATE ${TABLES[kind].documents} SET paid_amount = ?, payment_status = ?, payment_method = ?, bank_id = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [
        paidAmount,
        paidAmount + 0.001 >= trade.grandTotal ? "paid" : "partial",
        body.paymentMethod,
        body.bankId ?? (await cashBankId(tx)),
        nowIso(),
        trade.id,
      ],
    );
    const operationId = uuidv7();
    const paymentId = await insertPayment(tx, session, {
      operationId,
      source: kind,
      sourceId: trade.id,
      reference: trade.reference,
      partyName: trade.partyName,
      method: body.paymentMethod,
      bankId: body.bankId ?? null,
      payslipUrl: body.payslipUrl ?? null,
      direction: kind === "sale" ? "in" : "out",
      amount,
      warehouseId: trade.warehouseId ?? null,
    });
    await enqueueOperation(tx, {
      id: operationId,
      entityType: "payment",
      entityId: paymentId,
      operationType: "create",
      payload: { ...body, amount, kind, documentId: trade.id, clientId: paymentId },
      dependsOn: [trade.id, body.bankId],
      documentId: trade.id,
    });
    return trade.id;
  });
  return getTrade(kind, localId);
}

export async function listTradePayments(kind: Kind, id: string): Promise<LedgerTransaction[]> {
  const trade = await getTrade(kind, id);
  return readPayments("p.source = ? AND p.source_id = ?", [kind, trade.id], "ASC");
}

export async function listLedger(bankId?: string): Promise<LedgerTransaction[]> {
  return bankId ? readPayments("p.bank_id = ?", [bankId], "DESC") : readPayments("1", [], "DESC");
}

async function readPayments(filter: string, params: SqlValue[], order: "ASC" | "DESC") {
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    `SELECT p.*, b.name as bank_name, b.account_number as account_number, b.kind as account_kind
     FROM payments p LEFT JOIN banks b ON b.id = p.bank_id
     WHERE p.tenant_id = ? AND p.deleted_at IS NULL AND ${filter} ORDER BY p.created_at ${order}`,
    [db.slug, ...params],
  );
  return rows.map(toPayment);
}

export async function listBanks(): Promise<Bank[]> {
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    `SELECT b.*, (SELECT COALESCE(SUM(CASE WHEN p.direction = 'in' THEN p.amount ELSE -p.amount END), 0)
                  FROM payments p WHERE p.bank_id = b.id AND p.deleted_at IS NULL) as movement
     FROM banks b WHERE b.tenant_id = ? AND b.deleted_at IS NULL ORDER BY b.kind <> 'cash', b.name COLLATE NOCASE`,
    [db.slug],
  );
  return rows.map((bank) => ({
    id: String(bank.id),
    name: String(bank.name),
    accountNumber: asText(bank.account_number),
    kind: bank.kind === "cash" ? "cash" : "bank",
    openingBalance: asNumber(bank.opening_balance),
    balance: round2(asNumber(bank.opening_balance) + asNumber(bank.movement)),
  }));
}

export async function saveBank(body: { name: string; accountNumber?: string; openingBalance?: number }) {
  const { db } = await requireDatabase();
  const name = body.name.trim();
  if (!name) throw new Error("Bank name is required");
  const id = uuidv7();
  const stamped = nowIso();
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO banks (id, tenant_id, server_id, name, account_number, kind, opening_balance, created_at, updated_at, sync_status, version)
       VALUES (?, ?, NULL, ?, ?, 'bank', ?, ?, ?, 'pending', 1)`,
      [id, tx.slug, name, body.accountNumber?.trim() || null, round2(Number(body.openingBalance) || 0), stamped, stamped],
    );
    await enqueueOperation(tx, { id: uuidv7(), entityType: "bank", entityId: id, operationType: "create", payload: { ...body, clientId: id } });
  });
  return (await listBanks()).find((bank) => bank.id === id)!;
}

export async function removeBank(id: string) {
  const { db } = await requireDatabase();
  await db.transaction(async (tx) => {
    const current = await tx.get<SqlRow>("SELECT * FROM banks WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
    if (!current) throw new Error("Bank not found");
    if (current.kind === "cash") throw new Error("The cash account cannot be deleted");
    const localId = String(current.id);
    await assertNotWaitedOn(tx, localId);
    if (await forgetUnsent(tx, localId)) return;
    await tx.run("UPDATE banks SET deleted_at = ?, sync_status = 'pending' WHERE id = ?", [nowIso(), localId]);
    await enqueueOperation(tx, { id: uuidv7(), entityType: "bank", entityId: localId, operationType: "delete", payload: { id: localId } });
  });
  return { deleted: true };
}

async function findTrade(db: OfflineDatabase, kind: Kind, id: string) {
  const { documents, missing } = TABLES[kind];
  const row = await db.get<SqlRow>(`SELECT * FROM ${documents} WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL`, [id, id]);
  if (!row) throw new Error(missing);
  return row;
}

async function productsOf(db: OfflineDatabase, lines: TradeInput["lines"]) {
  const products = new Map<string, SqlRow>();
  for (const id of new Set((Array.isArray(lines) ? lines : []).map((line) => line.productId))) {
    const row = id ? await db.get<SqlRow>("SELECT * FROM products WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]) : null;
    if (row) products.set(id, row);
  }
  return products;
}

function itemLines(items: SqlRow[]) {
  return items.map((item) => ({ productId: String(item.product_id), qty: asNumber(item.qty) }));
}

/** A sale takes stock and a purchase brings it. Giving back is the opposite. */
function moveLines(
  db: OfflineDatabase,
  kind: Kind,
  operationId: string,
  warehouseId: string,
  lines: { productId: string; qty: number }[],
  step: "take" | "give back",
  allowNegative: boolean,
) {
  const direction = (kind === "sale") === (step === "take") ? -1 : 1;
  return applyMovement(db, { operationId, warehouseId, lines, direction, reason: kind, allowNegative });
}

async function cashBankId(db: OfflineDatabase) {
  return (await db.get<{ id: string }>("SELECT id FROM banks WHERE kind = 'cash' AND deleted_at IS NULL LIMIT 1"))?.id ?? null;
}

function parseLines(kind: Kind, input: TradeInput["lines"], products: Map<string, SqlRow>, charges: boolean) {
  if (!Array.isArray(input) || input.length === 0) throw new Error("Add at least one product");
  return input.map((line) => {
    const product = products.get(line.productId);
    if (!product) throw new Error("Choose a product");
    const qty = Number(line.qty);
    const unitPrice = Number(line.unitPrice);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error(`Quantity for ${product.name} must be greater than zero`);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error(`Price for ${product.name} must be zero or greater`);
    const priced = charges
      ? resolveLineTax({
          qty: round2(qty),
          unitPrice: round2(unitPrice),
          discount: Number(line.discount ?? 0),
          suppliedTax: line.tax,
          suppliedType: line.taxType,
          productRate: asNumber(product.order_tax),
          productType: product.tax_type,
        })
      : resolveLineTax({
          qty: round2(qty),
          unitPrice: round2(unitPrice),
          discount: 0,
          suppliedTax: 0,
          suppliedType: "exclusive",
          productRate: 0,
          productType: "exclusive",
        });
    const unit = (line.unit || (kind === "sale" ? product.sales_unit : product.purchase_unit) || product.unit || "") as string;
    return {
      productId: String(product.id),
      productName: String(product.name),
      productCode: String(product.code),
      qty: round2(qty),
      unitPrice: round2(unitPrice),
      discount: priced.discount,
      tax: priced.tax,
      taxType: priced.taxType,
      unit: String(unit),
      payable: priced.payable,
    };
  });
}

function resolvePayment(body: TradeInput, grandTotal: number) {
  const status = body.paymentStatus;
  if (status !== "pending" && status !== "partial" && status !== "paid") throw new Error("Choose a payment status");
  if (status === "pending") return { status, method: null, bankId: null, paidAmount: 0, legs: [] as { method: "cash" | "bank"; amount: number; bankId: string | null; payslipUrl: string | null }[] };
  const raw =
    Array.isArray(body.payments) && body.payments.length > 0
      ? body.payments
      : [{ paymentMethod: body.paymentMethod, amount: status === "paid" ? grandTotal : body.paidAmount, bankId: body.bankId, payslipUrl: body.payslipUrl }];
  const legs = raw.map((item) => {
    const method = item.paymentMethod;
    if (method !== "cash" && method !== "bank") throw new Error("Choose a payment method");
    if (method === "bank" && !item.bankId) throw new Error("Choose a bank");
    const amount = round2(Number(item.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Each payment must be more than zero");
    return { method, amount, bankId: item.bankId ?? null, payslipUrl: item.payslipUrl ?? null };
  });
  const paidAmount = round2(legs.reduce((sum, leg) => sum + leg.amount, 0));
  if (status === "paid" && Math.abs(paidAmount - grandTotal) > 0.001) throw new Error("Paid payments must add up to the total");
  if (status === "partial" && (paidAmount <= 0 || paidAmount + 0.001 >= grandTotal)) {
    throw new Error("Partial payments must add up to more than zero and less than the total");
  }
  return {
    status,
    method: new Set(legs.map((leg) => leg.method)).size === 1 ? legs[0].method : null,
    bankId: legs.length === 1 ? legs[0].bankId : null,
    paidAmount,
    legs,
  };
}

async function insertItems(db: OfflineDatabase, kind: Kind, documentId: string, lines: SavedTrade["lines"]) {
  const { items, key } = TABLES[kind];
  for (const [index, line] of lines.entries()) {
    await db.run(
      `INSERT INTO ${items} (id, tenant_id, ${key}, product_id, qty, unit, unit_price, discount, tax, tax_type, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv7(), db.slug, documentId, line.productId, line.qty, line.unit, line.unitPrice, line.discount, line.tax, line.taxType, index],
    );
  }
}

/** Shown until the server's own payments arrive with the answer to `operationId`. */
export async function insertPayment(
  db: OfflineDatabase,
  session: LocalSession,
  input: {
    operationId: string;
    source: string;
    sourceId: string;
    reference: string;
    partyName: string;
    method: string;
    bankId: string | null;
    payslipUrl: string | null;
    direction: "in" | "out";
    amount: number;
    warehouseId: string | null;
    createdAt?: string;
  },
) {
  const id = uuidv7();
  const stamped = nowIso();
  await db.run(
    `INSERT INTO payments (
      id, tenant_id, server_id, source, source_id, reference, party_name, method, bank_id, payslip_url, direction, amount, warehouse_id,
      created_at, updated_at, created_by_id, sync_status, confirmation, version, operation_id
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1, ?)`,
    [
      id,
      db.slug,
      input.source,
      input.sourceId,
      input.reference,
      input.partyName,
      input.method,
      input.method === "cash" ? await cashBankId(db) : input.bankId,
      input.payslipUrl,
      input.direction,
      input.amount,
      input.warehouseId,
      input.createdAt ?? stamped,
      stamped,
      session.userId,
      input.operationId,
    ],
  );
  return id;
}

function toTrade(row: SqlRow, items: SqlRow[]): Trade {
  const lines: TradeLine[] = items.map((item) => {
    const net = round2(asNumber(item.qty) * asNumber(item.unit_price) - asNumber(item.discount));
    return {
      productId: String(item.product_id),
      productName: asText(item.product_name) ?? "Deleted product",
      productCode: asText(item.product_code) ?? "—",
      qty: asNumber(item.qty),
      unit: asText(item.unit) ?? undefined,
      unitPrice: asNumber(item.unit_price),
      discount: asNumber(item.discount),
      tax: asNumber(item.tax),
      taxType: taxTypeOf(item.tax_type),
      lineTotal: payableAmount(net, asNumber(item.tax), taxTypeOf(item.tax_type)),
    };
  });
  const subtotal = round2(lines.reduce((sum, line) => sum + (line.lineTotal ?? 0), 0));
  const grandTotal = round2(subtotal - asNumber(row.discount));
  const paidAmount = asNumber(row.paid_amount);
  return {
    id: String(row.id),
    reference: String(row.reference),
    partyId: String(row.party_id),
    partyName: asText(row.party_name) ?? "Unknown",
    warehouseId: String(row.warehouse_id),
    warehouseName: asText(row.warehouse_name) ?? "Unknown",
    lines,
    discount: asNumber(row.discount),
    grandTotal,
    paidAmount,
    due: round2(grandTotal - paidAmount),
    paymentStatus: String(row.payment_status) as PaymentStatus,
    fulfillmentStatus: asText(row.fulfillment_status) ?? undefined,
    notes: asText(row.notes),
    date: asText(row.date) || dayOf(String(row.created_at)),
    returned: asNumber(row.returned) === 1,
    syncStatus: String(row.sync_status ?? "synced"),
    confirmation: row.confirmation === "server" ? "server" : "local",
  };
}

function toPayment(row: SqlRow): LedgerTransaction {
  return {
    id: String(row.id),
    source: String(row.source),
    reference: String(row.reference),
    partyName: String(row.party_name),
    method: row.method === "bank" ? "bank" : "cash",
    bankId: asText(row.bank_id),
    bankName: asText(row.bank_name),
    accountNumber: asText(row.account_number),
    accountKind: row.account_kind === "cash" ? "cash" : row.account_kind === "bank" ? "bank" : null,
    payslipUrl: asText(row.payslip_url),
    warehouseId: asText(row.warehouse_id),
    direction: row.direction === "out" ? "out" : "in",
    amount: asNumber(row.amount),
    createdAt: String(row.created_at),
  };
}
