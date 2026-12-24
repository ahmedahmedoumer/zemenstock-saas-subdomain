import type { Expense, ExpenseCategory } from "@/lib/api";
import { asNumber, asText, emptyToNull, nowIso, requireDatabase } from "@/lib/offline/context";
import type { SqlRow } from "@/lib/offline/db";
import { uuidv7 } from "@/lib/offline/ids";
import { round2 } from "@/lib/offline/money";
import { enqueueOperation } from "@/lib/offline/queue";
import { nextReference } from "@/lib/offline/references";
import { insertPayment } from "@/lib/offline/trade-store";

export type ExpenseInput = {
  categoryId: string;
  warehouseId: string;
  amount: number;
  paymentMethod: "cash";
  schedule: "fixed";
  date: string;
  details?: string | null;
};

export async function listExpenses(): Promise<Expense[]> {
  const { db } = await requireDatabase();
  const rows = await db.all<SqlRow>(
    `SELECT e.*, w.name as warehouse_name, c.name as current_category FROM expenses e
     LEFT JOIN warehouses w ON w.id = e.warehouse_id LEFT JOIN expense_categories c ON c.id = e.category_id AND c.deleted_at IS NULL
     WHERE e.tenant_id = ? AND e.deleted_at IS NULL ORDER BY COALESCE(e.date, e.start_date) DESC, e.created_at DESC`,
    [db.slug],
  );
  return rows.map((row) => ({
    id: String(row.id),
    reference: String(row.reference),
    categoryId: asText(row.category_id) ?? undefined,
    categoryName: asText(row.current_category) ?? asText(row.category_name) ?? "Unknown",
    warehouseId: String(row.warehouse_id),
    warehouseName: asText(row.warehouse_name) ?? "Unknown",
    amount: asNumber(row.amount),
    paymentMethod: row.payment_method === "bank" ? "bank" : "cash",
    date: asText(row.date),
    startDate: asText(row.start_date),
    endDate: asText(row.end_date),
    details: asText(row.details),
  }));
}

export async function listExpenseCategories(): Promise<ExpenseCategory[]> {
  const { db } = await requireDatabase();
  return db.all<{ id: string; name: string }>(
    "SELECT id, name FROM expense_categories WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE",
    [db.slug],
  );
}

export async function saveExpenseCategory(name: string): Promise<ExpenseCategory> {
  const { db } = await requireDatabase();
  const clean = name.trim();
  if (!clean) throw new Error("Enter a category name.");
  const id = uuidv7();
  const stamped = nowIso();
  await db.transaction(async (tx) => {
    const same = await tx.get("SELECT id FROM expense_categories WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE", [clean]);
    if (same) throw new Error("This category already exists");
    await tx.run(
      `INSERT INTO expense_categories (id, tenant_id, name, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, 'pending')`,
      [id, tx.slug, clean, stamped, stamped],
    );
    await enqueueOperation(tx, {
      id: uuidv7(),
      entityType: "expense_category",
      entityId: id,
      operationType: "create",
      payload: { name: clean, clientId: id },
    });
  });
  return { id, name: clean };
}

export async function saveExpense(body: ExpenseInput): Promise<Expense> {
  const { db, session } = await requireDatabase();
  const id = uuidv7();
  const operationId = uuidv7();
  await db.transaction(async (tx) => {
    const category = await tx.get<{ id: string; name: string }>("SELECT id, name FROM expense_categories WHERE id = ? AND deleted_at IS NULL", [
      body.categoryId,
    ]);
    if (!category) throw new Error("Choose a category");
    const warehouse = await tx.get<{ id: string }>("SELECT id FROM warehouses WHERE id = ? AND deleted_at IS NULL", [body.warehouseId]);
    if (!warehouse) throw new Error("Choose a warehouse");
    const amount = round2(Number(body.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Amount must be greater than zero");
    const reference = await nextReference(tx, "expenses", "EX");
    const stamped = nowIso();
    await tx.run(
      `INSERT INTO expenses (id, tenant_id, reference, category_id, category_name, warehouse_id, amount, payment_method, schedule, date, details,
         created_at, updated_at, created_by_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'cash', 'fixed', ?, ?, ?, ?, ?)`,
      [id, tx.slug, reference, category.id, category.name, warehouse.id, amount, body.date, emptyToNull(body.details), stamped, stamped, session.userId],
    );
    await insertPayment(tx, session, {
      operationId,
      source: "expense",
      sourceId: id,
      reference,
      partyName: category.name,
      method: "cash",
      bankId: null,
      payslipUrl: null,
      direction: "out",
      amount,
      warehouseId: warehouse.id,
      createdAt: `${body.date}T12:00:00.000Z`,
    });
    await enqueueOperation(tx, {
      id: operationId,
      entityType: "expense",
      entityId: id,
      operationType: "create",
      payload: { ...body, amount, clientId: id },
      dependsOn: [category.id, warehouse.id],
    });
  });
  return (await listExpenses()).find((expense) => expense.id === id)!;
}
