import type { DashboardReport, Trade } from "@/lib/api";
import { asNumber, requireDatabase } from "@/lib/offline/context";
import type { SqlRow } from "@/lib/offline/db";
import { listExpenses } from "@/lib/offline/expense-store";
import { round2 } from "@/lib/offline/money";
import { listTrades } from "@/lib/offline/trade-store";

/** The server's dashboard report, worked out from the records on this phone. It counts unsent changes too. */
export async function localDashboard(query: { from: string; to: string; warehouseId?: string }): Promise<DashboardReport> {
  const { db } = await requireDatabase();
  const { from, to, warehouseId } = query;
  const inWarehouse = warehouseId ? " AND warehouse_id = ?" : "";
  const params = [db.slug, from, to, ...(warehouseId ? [warehouseId] : [])];
  const [sales, purchases, expenses, products, payments, returns] = await Promise.all([
    listTrades("sale", query),
    listTrades("purchase", query),
    listExpenses(),
    db.all<{ id: string; cost: number }>("SELECT id, cost FROM products"),
    db.all<SqlRow>(
      `SELECT DATE(created_at, '+3 hours') as day, direction, SUM(amount) as amount FROM payments
       WHERE tenant_id = ? AND deleted_at IS NULL AND DATE(created_at, '+3 hours') BETWEEN ? AND ?${inWarehouse} GROUP BY day, direction`,
      params,
    ),
    db.all<SqlRow>(
      `SELECT r.kind as kind, SUM(ROUND(i.qty * i.unit_price - i.discount, 2)) as amount, SUM(i.qty * COALESCE(p.cost, 0)) as cost
       FROM stock_returns r JOIN stock_return_items i ON i.return_id = r.id LEFT JOIN products p ON p.id = i.product_id
       WHERE r.tenant_id = ? AND r.deleted_at IS NULL AND DATE(r.created_at, '+3 hours') BETWEEN ? AND ?${inWarehouse.replace("warehouse_id", "r.warehouse_id")}
       GROUP BY r.kind`,
      params,
    ),
  ]);
  const costOf = new Map(products.map((product) => [product.id, asNumber(product.cost)]));
  const total = (trades: Trade[]) => round2(trades.reduce((sum, trade) => sum + trade.grandTotal, 0));
  const byDay = (trades: Trade[]) => {
    const days = new Map<string, number>();
    for (const trade of trades) days.set(trade.date, round2((days.get(trade.date) ?? 0) + trade.grandTotal));
    return days;
  };
  const cost = sales.reduce((sum, sale) => sum + sale.lines.reduce((of, line) => of + line.qty * (costOf.get(line.productId) ?? 0), 0), 0);
  const returned = (kind: string) => returns.find((row) => row.kind === kind);
  const salesReturn = round2(asNumber(returned("sale")?.amount));
  const expenseTotal = round2(
    expenses
      .filter((expense) => !warehouseId || expense.warehouseId === warehouseId)
      .reduce((sum, expense) => sum + expenseWithin(expense, from, to), 0),
  );
  const salesByDay = byDay(sales);
  const purchasesByDay = byDay(purchases);
  const moved = new Map(payments.map((row) => [`${row.day}:${row.direction}`, round2(asNumber(row.amount))]));

  const topProducts = new Map<string, { id: string; name: string; qty: number; amount: number }>();
  const topCustomers = new Map<string, { id: string; name: string; amount: number }>();
  for (const sale of sales) {
    const subtotal = sale.lines.reduce((sum, line) => sum + (line.lineTotal ?? 0), 0);
    for (const line of sale.lines) {
      const row = topProducts.get(line.productId) ?? { id: line.productId, name: line.productName, qty: 0, amount: 0 };
      row.qty = round2(row.qty + line.qty);
      row.amount = round2(row.amount + (subtotal > 0 ? round2(((line.lineTotal ?? 0) / subtotal) * sale.grandTotal) : 0));
      topProducts.set(line.productId, row);
    }
    const id = sale.partyId ?? sale.partyName;
    const customer = topCustomers.get(id) ?? { id, name: sale.partyName, amount: 0 };
    customer.amount = round2(customer.amount + sale.grandTotal);
    topCustomers.set(id, customer);
  }
  const salesTotal = total(sales);
  return {
    from,
    to,
    sales: salesTotal,
    purchases: total(purchases),
    salesReturn,
    purchasesReturn: round2(asNumber(returned("purchase")?.amount)),
    expenses: expenseTotal,
    profit: round2(salesTotal - salesReturn - (cost - asNumber(returned("sale")?.cost)) - expenseTotal),
    series: eachDay(from, to).map((date) => ({
      date,
      sales: salesByDay.get(date) ?? 0,
      purchases: purchasesByDay.get(date) ?? 0,
      sent: moved.get(`${date}:out`) ?? 0,
      received: moved.get(`${date}:in`) ?? 0,
    })),
    topProducts: [...topProducts.values()].sort((left, right) => right.amount - left.amount).slice(0, 5),
    topCustomers: [...topCustomers.values()].sort((left, right) => right.amount - left.amount).slice(0, 5),
    recentSales: sales.slice(0, 5).map((sale) => ({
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

/** The part of an expense that falls on these days. One spread over a period counts a share for each day. */
export function expenseWithin(
  expense: { amount: number; date: string | null; startDate?: string | null; endDate?: string | null },
  from: string,
  to: string,
) {
  if (expense.date || !expense.startDate || !expense.endDate) {
    const date = expense.date ?? "";
    return date >= from && date <= to ? expense.amount : 0;
  }
  const days = eachDay(expense.startDate, expense.endDate);
  if (!days.length) return 0;
  const share = Math.floor((expense.amount * 100) / days.length) / 100;
  const last = round2(expense.amount - share * (days.length - 1));
  return round2(days.reduce((sum, date, index) => (date < from || date > to ? sum : sum + (index === days.length - 1 ? last : share)), 0));
}

/** Calendar days, counted in UTC so a clock change never repeats or drops one. */
export function eachDay(from: string, to: string) {
  const days: string[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  while (days.length < 3660) {
    const date = Number.isNaN(cursor.getTime()) ? "" : cursor.toISOString().slice(0, 10);
    if (!date || date > to) break;
    days.push(date);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}
