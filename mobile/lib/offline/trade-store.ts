import type {
  Bank,
  DashboardReport,
  LedgerTransaction,
  NamedRecord,
  PaymentStatus,
  ReturnSource,
  Trade,
  TradeInput,
  TradeLine,
} from "@/lib/api";
import { asNumber, asText, nowIso, requireDatabase } from "@/lib/offline/context";
import type { OfflineDatabase, SqlRow } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { applyMovement } from "@/lib/offline/ledger";
import { nextReference, payableAmount, resolveLineTax, round2, taxTypeOf } from "@/lib/offline/money";
import { enqueueOperation } from "@/lib/offline/queue";
import { readCompanySettings } from "@/lib/offline/catalog-store";

type Kind = "sale" | "purchase";

export async function listTrades(kind: Kind): Promise<Trade[]> {
  const { db, session } = await requireDatabase();
  const table = kind === "sale" ? "sales" : "purchases";
  const itemTable = kind === "sale" ? "sale_items" : "purchase_items";
  const fk = kind === "sale" ? "sale_id" : "purchase_id";
  const rows = await db.all<SqlRow>(`SELECT * FROM ${table} WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`, [session.tenantId]);
  const items = await db.all<SqlRow>(`SELECT * FROM ${itemTable} WHERE tenant_id = ? ORDER BY sort_order ASC`, [session.tenantId]);
  const people = await db.all<SqlRow>("SELECT id, name FROM people WHERE tenant_id = ?", [session.tenantId]);
  const warehouses = await db.all<SqlRow>("SELECT id, name FROM warehouses WHERE tenant_id = ?", [session.tenantId]);
  const products = await db.all<SqlRow>("SELECT id, name, code FROM products WHERE tenant_id = ?", [session.tenantId]);
  const returns = await db.all<SqlRow>("SELECT source_id FROM stock_returns WHERE tenant_id = ? AND kind = ? AND deleted_at IS NULL", [
    session.tenantId,
    kind,
  ]);
  const returned = new Set(returns.map((row) => String(row.source_id)));
  return rows.map((row) => toTrade(row, items.filter((item) => String(item[fk]) === String(row.id)), people, warehouses, products, returned));
}

export async function getTrade(kind: Kind, id: string): Promise<Trade> {
  const trade = (await listTrades(kind)).find((item) => item.id === id);
  if (!trade) throw new Error(kind === "sale" ? "Sale not found" : "Purchase not found");
  return trade;
}

export async function saveTrade(kind: Kind, body: TradeInput, editingId?: string): Promise<Trade> {
  const { db, session } = await requireDatabase();
  const settings = await readCompanySettings();
  const charges = settings.taxDiscountEnabled !== false;
  const role = kind === "sale" ? "customer" : "supplier";
  const party = await db.get<SqlRow>("SELECT * FROM people WHERE (id = ? OR server_id = ?) AND role = ? AND deleted_at IS NULL", [
    body.partyId,
    body.partyId,
    role,
  ]);
  if (!party) throw new Error(kind === "sale" ? "Choose a customer" : "Choose a supplier");
  const warehouse = await db.get<SqlRow>("SELECT * FROM warehouses WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [
    body.warehouseId,
    body.warehouseId,
  ]);
  if (!warehouse) throw new Error("Choose a warehouse");
  const products = await db.all<SqlRow>("SELECT * FROM products WHERE tenant_id = ? AND deleted_at IS NULL", [session.tenantId]);
  const lines = parseLines(kind, body.lines, products, charges);
  const subtotal = round2(lines.reduce((sum, line) => sum + line.net, 0));
  const discount = charges ? round2(Number(body.discount ?? 0)) : 0;
  if (discount < 0) throw new Error("Discount must be zero or greater");
  if (discount > subtotal) throw new Error("Discount cannot be more than the total");
  const grandTotal = round2(subtotal - discount);
  const payment = resolvePayment(body, grandTotal);
  const fulfillment = body.fulfillmentStatus?.trim() || (kind === "sale" ? "completed" : "received");
  const moves = kind === "sale" ? fulfillment === "completed" || fulfillment === "delivered" : fulfillment === "received";
  const stamped = nowIso();
  const table = kind === "sale" ? "sales" : "purchases";
  const itemTable = kind === "sale" ? "sale_items" : "purchase_items";
  const fk = kind === "sale" ? "sale_id" : "purchase_id";
  const prefix = kind === "sale" ? "SL" : "PR";
  const allowNegative = kind === "sale" && settings.allowNegativeSale === true;

  const id = await db.transaction(async () => {
    if (editingId) {
      const current = await db.get<SqlRow>(`SELECT * FROM ${table} WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL`, [editingId, editingId]);
      if (!current) throw new Error(kind === "sale" ? "Sale not found" : "Purchase not found");
      const previousItems = await db.all<SqlRow>(`SELECT * FROM ${itemTable} WHERE ${fk} = ?`, [String(current.id)]);
      const previousMoves = kind === "sale"
        ? String(current.fulfillment_status) === "completed" || String(current.fulfillment_status) === "delivered"
        : String(current.fulfillment_status) === "received";
      if (previousMoves) {
        await applyMovement(db, {
          tenantId: session.tenantId,
          warehouseId: String(current.warehouse_id),
          lines: previousItems.map((item) => ({ productId: String(item.product_id), qty: asNumber(item.qty) })),
          direction: kind === "sale" ? 1 : -1,
          reason: `${kind}-edit-undo`,
          sourceType: `${kind}:undo`,
          sourceId: String(current.id),
          confirmation: "local",
          allowNegative: true,
        });
      }
      if (moves) {
        await applyMovement(db, {
          tenantId: session.tenantId,
          warehouseId: String(warehouse.id),
          lines: lines.map((line) => ({ productId: line.productId, qty: line.qty })),
          direction: kind === "sale" ? -1 : 1,
          reason: kind,
          sourceType: kind,
          sourceId: String(current.id),
          confirmation: "local",
          allowNegative,
        });
      }
      const paidAmount = asNumber(current.paid_amount);
      if (paidAmount - grandTotal > 0.001) throw new Error("The new total is less than the amount already paid");
      const paymentStatus: PaymentStatus = paidAmount <= 0 ? "pending" : paidAmount + 0.001 >= grandTotal ? "paid" : "partial";
      await db.run(
        `UPDATE ${table} SET party_id = ?, warehouse_id = ?, discount = ?, payment_status = ?, fulfillment_status = ?, notes = ?, date = ?,
          updated_at = ?, sync_status = 'pending', confirmation = 'local', version = version + 1 WHERE id = ?`,
        [String(party.id), String(warehouse.id), discount, paymentStatus, fulfillment, body.notes ?? null, body.date, stamped, String(current.id)],
      );
      await db.run(`DELETE FROM ${itemTable} WHERE ${fk} = ?`, [String(current.id)]);
      await insertItems(db, session.tenantId, itemTable, fk, String(current.id), lines);
      await enqueueOperation(db, {
        entityType: kind,
        entityId: String(current.id),
        operationType: "update",
        tenantId: session.tenantId,
        payload: { ...body, id: current.server_id || current.id },
        dependsOn: current.server_id ? [] : [String(current.id)],
      });
      return String(current.id);
    }

    const existing = await db.all<{ reference: string }>(`SELECT reference FROM ${table} WHERE tenant_id = ?`, [session.tenantId]);
    const localId = uuidv7();
    const reference = nextReference(existing, prefix);
    if (moves) {
      await applyMovement(db, {
        tenantId: session.tenantId,
        warehouseId: String(warehouse.id),
        lines: lines.map((line) => ({ productId: line.productId, qty: line.qty })),
        direction: kind === "sale" ? -1 : 1,
        reason: kind,
        sourceType: kind,
        sourceId: localId,
        confirmation: "local",
        allowNegative,
      });
    }
    await db.run(
      `INSERT INTO ${table} (
        id, tenant_id, server_id, reference, party_id, warehouse_id, discount, payment_status, payment_method, bank_id, paid_amount,
        fulfillment_status, notes, date, created_at, updated_at, created_by_id, sync_status, confirmation, version
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1)`,
      [
        localId,
        session.tenantId,
        reference,
        String(party.id),
        String(warehouse.id),
        discount,
        payment.status,
        payment.method,
        payment.bankId,
        payment.paidAmount,
        fulfillment,
        body.notes ?? null,
        body.date,
        stamped,
        stamped,
        session.userId,
      ],
    );
    await insertItems(db, session.tenantId, itemTable, fk, localId, lines);
    for (const leg of payment.legs) {
      await insertPayment(db, session, {
        source: kind,
        sourceId: localId,
        reference,
        partyName: String(party.name),
        method: leg.method,
        bankId: leg.bankId,
        payslipUrl: leg.payslipUrl,
        direction: kind === "sale" ? "in" : "out",
        amount: leg.amount,
        warehouseId: String(warehouse.id),
      });
    }
    const depends = [String(party.id), String(warehouse.id), ...lines.map((line) => line.productId)].filter(Boolean);
    await enqueueOperation(db, {
      entityType: kind,
      entityId: localId,
      operationType: "transaction",
      tenantId: session.tenantId,
      payload: { ...body, clientId: localId, reference },
      dependsOn: depends,
    });
    return localId;
  });
  return getTrade(kind, id);
}

export async function deleteTrade(kind: Kind, id: string) {
  const { db, session } = await requireDatabase();
  const table = kind === "sale" ? "sales" : "purchases";
  const itemTable = kind === "sale" ? "sale_items" : "purchase_items";
  const fk = kind === "sale" ? "sale_id" : "purchase_id";
  await db.transaction(async () => {
    const current = await db.get<SqlRow>(`SELECT * FROM ${table} WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL`, [id, id]);
    if (!current) throw new Error(kind === "sale" ? "Sale not found" : "Purchase not found");
    const returned = await db.get<SqlRow>("SELECT id FROM stock_returns WHERE source_id = ? AND deleted_at IS NULL", [String(current.id)]);
    if (returned) throw new Error(kind === "sale" ? "This sale has a return. Delete the return first." : "This purchase has a return. Delete the return first.");
    const items = await db.all<SqlRow>(`SELECT * FROM ${itemTable} WHERE ${fk} = ?`, [String(current.id)]);
    const moves = kind === "sale"
      ? String(current.fulfillment_status) === "completed" || String(current.fulfillment_status) === "delivered"
      : String(current.fulfillment_status) === "received";
    if (moves) {
      await applyMovement(db, {
        tenantId: session.tenantId,
        warehouseId: String(current.warehouse_id),
        lines: items.map((item) => ({ productId: String(item.product_id), qty: asNumber(item.qty) })),
        direction: kind === "sale" ? 1 : -1,
        reason: `${kind}-delete`,
        sourceType: `${kind}:delete`,
        sourceId: String(current.id),
        confirmation: "local",
        allowNegative: true,
      });
    }
    await db.run(`UPDATE ${table} SET deleted_at = ?, sync_status = 'pending' WHERE id = ?`, [nowIso(), String(current.id)]);
    await db.run("UPDATE payments SET deleted_at = ? WHERE source = ? AND source_id = ?", [nowIso(), kind, String(current.id)]);
    if (current.server_id) {
      await enqueueOperation(db, {
        entityType: kind,
        entityId: String(current.id),
        operationType: "delete",
        tenantId: session.tenantId,
        payload: { id: current.server_id },
      });
    } else {
      await db.run("UPDATE sync_queue SET status = 'synced' WHERE entity_id = ? AND status IN ('pending', 'failed')", [String(current.id)]);
    }
  });
  return { deleted: true };
}

export async function addTradePayment(
  kind: Kind,
  id: string,
  body: { amount: number; paymentMethod: "cash" | "bank"; bankId?: string | null; payslipUrl?: string | null },
) {
  const { db, session } = await requireDatabase();
  const trade = await getTrade(kind, id);
  if (trade.due <= 0.001) throw new Error("This document is already paid");
  const amount = round2(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount - trade.due > 0.001) {
    throw new Error("Payment must be more than zero and no more than the amount due");
  }
  const table = kind === "sale" ? "sales" : "purchases";
  const paidAmount = round2(trade.paidAmount + amount);
  const paymentStatus: PaymentStatus = paidAmount + 0.001 >= trade.grandTotal ? "paid" : "partial";
  await db.transaction(async () => {
    await db.run(`UPDATE ${table} SET paid_amount = ?, payment_status = ?, payment_method = ?, bank_id = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`, [
      paidAmount,
      paymentStatus,
      body.paymentMethod,
      body.bankId ?? null,
      nowIso(),
      trade.id,
    ]);
    const paymentId = await insertPayment(db, session, {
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
    const current = await db.get<SqlRow>(`SELECT server_id FROM ${table} WHERE id = ?`, [trade.id]);
    await enqueueOperation(db, {
      entityType: "payment",
      entityId: paymentId,
      operationType: "transaction",
      tenantId: session.tenantId,
      payload: { kind, documentId: current?.server_id || trade.id, clientId: paymentId, ...body },
      dependsOn: current?.server_id ? [] : [trade.id],
    });
  });
  return getTrade(kind, trade.id);
}

export async function listTradePayments(kind: Kind, id: string): Promise<LedgerTransaction[]> {
  const { db, session } = await requireDatabase();
  const trade = await getTrade(kind, id);
  const rows = await db.all<SqlRow>(
    "SELECT * FROM payments WHERE tenant_id = ? AND source = ? AND source_id = ? AND deleted_at IS NULL ORDER BY created_at ASC",
    [session.tenantId, kind, trade.id],
  );
  const banks = await db.all<SqlRow>("SELECT id, name FROM banks WHERE tenant_id = ?", [session.tenantId]);
  return rows.map((row) => toPayment(row, banks));
}

export async function listBanks(): Promise<Bank[]> {
  const { db, session } = await requireDatabase();
  const banks = await db.all<SqlRow>("SELECT * FROM banks WHERE tenant_id = ? AND deleted_at IS NULL", [session.tenantId]);
  const payments = await db.all<SqlRow>("SELECT * FROM payments WHERE tenant_id = ? AND deleted_at IS NULL", [session.tenantId]);
  return banks
    .map((bank) => {
      const related = payments.filter((payment) => String(payment.bank_id) === String(bank.id));
      const movement = related.reduce((sum, payment) => sum + (payment.direction === "in" ? asNumber(payment.amount) : -asNumber(payment.amount)), 0);
      return {
        id: String(bank.id),
        name: String(bank.name),
        accountNumber: asText(bank.account_number),
        kind: bank.kind === "cash" ? "cash" : "bank",
        openingBalance: asNumber(bank.opening_balance),
        balance: round2(asNumber(bank.opening_balance) + movement),
      } satisfies Bank;
    })
    .sort((left, right) => Number(left.kind !== "cash") - Number(right.kind !== "cash") || left.name.localeCompare(right.name));
}

export async function saveBank(body: { name: string; accountNumber?: string; openingBalance?: number }) {
  const { db, session } = await requireDatabase();
  const name = body.name.trim();
  if (!name) throw new Error("Bank name is required");
  const id = uuidv7();
  const stamped = nowIso();
  await db.run(
    `INSERT INTO banks (id, tenant_id, server_id, name, account_number, kind, opening_balance, created_at, updated_at, sync_status, version)
     VALUES (?, ?, NULL, ?, ?, 'bank', ?, ?, ?, 'pending', 1)`,
    [id, session.tenantId, name, body.accountNumber?.trim() || null, round2(Number(body.openingBalance) || 0), stamped, stamped],
  );
  await enqueueOperation(db, { entityType: "bank", entityId: id, operationType: "create", tenantId: session.tenantId, payload: { ...body, clientId: id } });
  return (await listBanks()).find((bank) => bank.id === id)!;
}

export async function removeBank(id: string) {
  const { db, session } = await requireDatabase();
  const current = await db.get<SqlRow>("SELECT * FROM banks WHERE (id = ? OR server_id = ?) AND deleted_at IS NULL", [id, id]);
  if (!current) throw new Error("Bank not found");
  if (current.kind === "cash") throw new Error("The cash account cannot be deleted");
  await db.run("UPDATE banks SET deleted_at = ?, sync_status = 'pending' WHERE id = ?", [nowIso(), String(current.id)]);
  await enqueueOperation(db, {
    entityType: "bank",
    entityId: String(current.id),
    operationType: "delete",
    tenantId: session.tenantId,
    payload: { id: current.server_id || current.id },
  });
  return { deleted: true };
}

export async function listLedger(bankId?: string): Promise<LedgerTransaction[]> {
  const { db, session } = await requireDatabase();
  const rows = bankId
    ? await db.all<SqlRow>("SELECT * FROM payments WHERE tenant_id = ? AND bank_id = ? AND deleted_at IS NULL ORDER BY created_at DESC", [
        session.tenantId,
        bankId,
      ])
    : await db.all<SqlRow>("SELECT * FROM payments WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at DESC", [session.tenantId]);
  const banks = await db.all<SqlRow>("SELECT id, name FROM banks WHERE tenant_id = ?", [session.tenantId]);
  return rows.map((row) => toPayment(row, banks));
}

export async function localDashboard(query: { from: string; to: string; warehouseId?: string }): Promise<DashboardReport> {
  const sales = (await listTrades("sale")).filter((item) => inRange(item.date, query.from, query.to) && (!query.warehouseId || item.warehouseId === query.warehouseId));
  const purchases = (await listTrades("purchase")).filter((item) => inRange(item.date, query.from, query.to) && (!query.warehouseId || item.warehouseId === query.warehouseId));
  const products = await (await import("@/lib/offline/catalog-store")).listProducts();
  const costOf = new Map(products.map((product) => [product.id, product.cost]));
  const salesTotal = round2(sales.reduce((sum, item) => sum + item.grandTotal, 0));
  const purchasesTotal = round2(purchases.reduce((sum, item) => sum + item.grandTotal, 0));
  const cogs = round2(sales.reduce((sum, sale) => sum + sale.lines.reduce((lineSum, line) => lineSum + line.qty * (costOf.get(line.productId) ?? 0), 0), 0));
  const days = eachDay(query.from, query.to);
  const series = days.map((date) => ({
    date,
    sales: round2(sales.filter((item) => item.date === date).reduce((sum, item) => sum + item.grandTotal, 0)),
    purchases: round2(purchases.filter((item) => item.date === date).reduce((sum, item) => sum + item.grandTotal, 0)),
    sent: 0,
    received: 0,
  }));
  const productTotals = new Map<string, { id: string; name: string; qty: number; amount: number }>();
  for (const sale of sales) {
    for (const line of sale.lines) {
      const current = productTotals.get(line.productId) ?? { id: line.productId, name: line.productName, qty: 0, amount: 0 };
      current.qty = round2(current.qty + line.qty);
      current.amount = round2(current.amount + (line.lineTotal ?? 0));
      productTotals.set(line.productId, current);
    }
  }
  const customerTotals = new Map<string, { id: string; name: string; amount: number }>();
  for (const sale of sales) {
    const current = customerTotals.get(sale.partyId ?? sale.partyName) ?? { id: sale.partyId ?? sale.partyName, name: sale.partyName, amount: 0 };
    current.amount = round2(current.amount + sale.grandTotal);
    customerTotals.set(current.id, current);
  }
  return {
    from: query.from,
    to: query.to,
    sales: salesTotal,
    purchases: purchasesTotal,
    salesReturn: 0,
    purchasesReturn: 0,
    expenses: 0,
    profit: round2(salesTotal - cogs),
    series,
    topProducts: [...productTotals.values()].sort((left, right) => right.amount - left.amount).slice(0, 5),
    topCustomers: [...customerTotals.values()].sort((left, right) => right.amount - left.amount).slice(0, 5),
    recentSales: [...sales].slice(0, 5).map((sale) => ({
      id: sale.id,
      reference: sale.reference,
      customer: sale.partyName,
      warehouse: sale.warehouseName,
      total: sale.grandTotal,
      paid: sale.paidAmount,
      due: sale.due,
      paymentStatus: sale.paymentStatus,
      date: sale.date,
    })),
  };
}

function parseLines(kind: Kind, input: TradeInput["lines"], products: SqlRow[], charges: boolean) {
  if (!Array.isArray(input) || input.length === 0) throw new Error("Add at least one product");
  return input.map((line) => {
    const product = products.find((item) => String(item.id) === line.productId || String(item.server_id) === line.productId);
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
      net: priced.net,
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

async function insertItems(
  db: OfflineDatabase,
  tenantId: string,
  table: string,
  fk: string,
  documentId: string,
  lines: { productId: string; qty: number; unit: string; unitPrice: number; discount: number; tax: number; taxType: string }[],
) {
  for (const [index, line] of lines.entries()) {
    await db.run(
      `INSERT INTO ${table} (id, tenant_id, ${fk}, product_id, qty, unit, unit_price, discount, tax, tax_type, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv7(), tenantId, documentId, line.productId, line.qty, line.unit, line.unitPrice, line.discount, line.tax, line.taxType, index],
    );
  }
}

async function insertPayment(
  db: OfflineDatabase,
  session: { tenantId: string; userId: string | null },
  input: {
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
  },
) {
  const id = uuidv7();
  const stamped = nowIso();
  await db.run(
    `INSERT INTO payments (
      id, tenant_id, server_id, source, source_id, reference, party_name, method, bank_id, payslip_url, direction, amount, warehouse_id,
      created_at, updated_at, created_by_id, sync_status, confirmation, version
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'local', 1)`,
    [
      id,
      session.tenantId,
      input.source,
      input.sourceId,
      input.reference,
      input.partyName,
      input.method,
      input.bankId,
      input.payslipUrl,
      input.direction,
      input.amount,
      input.warehouseId,
      stamped,
      stamped,
      session.userId,
    ],
  );
  return id;
}

function toTrade(
  row: SqlRow,
  items: SqlRow[],
  people: SqlRow[],
  warehouses: SqlRow[],
  products: SqlRow[],
  returned: Set<string>,
): Trade {
  const lines: TradeLine[] = items.map((item) => {
    const product = products.find((entry) => String(entry.id) === String(item.product_id));
    const net = round2(asNumber(item.qty) * asNumber(item.unit_price) - asNumber(item.discount));
    return {
      productId: String(item.product_id),
      productName: product ? String(product.name) : "Deleted product",
      productCode: product ? String(product.code) : "—",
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
    partyName: people.find((person) => String(person.id) === String(row.party_id))?.name?.toString() ?? "Unknown",
    warehouseId: String(row.warehouse_id),
    warehouseName: warehouses.find((warehouse) => String(warehouse.id) === String(row.warehouse_id))?.name?.toString() ?? "Unknown",
    lines,
    discount: asNumber(row.discount),
    grandTotal,
    paidAmount,
    due: round2(grandTotal - paidAmount),
    paymentStatus: String(row.payment_status) as PaymentStatus,
    fulfillmentStatus: asText(row.fulfillment_status) ?? undefined,
    notes: asText(row.notes),
    date: asText(row.date) || String(row.created_at).slice(0, 10),
    returned: returned.has(String(row.id)),
    syncStatus: String(row.sync_status ?? "synced"),
    confirmation: row.confirmation === "server" ? "server" : "local",
  };
}

function toPayment(row: SqlRow, banks: SqlRow[]): LedgerTransaction {
  const bank = banks.find((item) => String(item.id) === String(row.bank_id));
  return {
    id: String(row.id),
    source: String(row.source),
    reference: String(row.reference),
    partyName: String(row.party_name),
    method: row.method === "bank" ? "bank" : "cash",
    bankId: asText(row.bank_id),
    bankName: bank ? String(bank.name) : null,
    payslipUrl: asText(row.payslip_url),
    direction: row.direction === "out" ? "out" : "in",
    amount: asNumber(row.amount),
    createdAt: String(row.created_at),
  };
}

function inRange(date: string, from: string, to: string) {
  return date >= from && date <= to;
}

function eachDay(from: string, to: string) {
  const days: string[] = [];
  const cursor = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  while (cursor <= end && days.length < 366) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

export type { NamedRecord, ReturnSource };
