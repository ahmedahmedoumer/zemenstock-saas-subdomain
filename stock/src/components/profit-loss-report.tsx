"use client";

import { useMemo, type ReactNode } from "react";
import { ReportExports, ReportFilterBar } from "@/components/report-filters";
import { ExpenseIcon, ProfitIcon, PurchasesIcon, PurchasesReturnIcon, SalesIcon, SalesReturnIcon } from "@/components/icons";
import {
  Expense,
  LedgerTransaction,
  Product,
  Trade,
  money,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { errorText, useExpenses, useProducts, usePurchases, useReturns, useSales, useTransactions } from "@/lib/queries";
import { dayOf, documentDay, useReportFilters } from "@/lib/report-range";

function inRange(day: string, from: string, to: string) {
  return day >= from && day <= to;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function eachDay(start: string, end: string) {
  if (!start || !end || start > end) return [];
  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00.000Z`);
  const last = new Date(`${end}T00:00:00.000Z`);
  while (cursor.getTime() <= last.getTime()) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function expenseAmount(expense: Expense, from: string, to: string) {
  if (expense.schedule === "fixed") {
    const day = expense.date ?? dayOf(expense.createdAt);
    return day >= from && day <= to ? expense.amount : 0;
  }
  const days = eachDay(expense.startDate ?? "", expense.endDate ?? "");
  if (days.length === 0) return 0;
  const base = Math.floor((expense.amount * 100) / days.length) / 100;
  let used = 0;
  let total = 0;
  days.forEach((day, index) => {
    const amount = index === days.length - 1 ? round2(expense.amount - used) : base;
    used = round2(used + amount);
    if (day >= from && day <= to) total = round2(total + amount);
  });
  return total;
}

function productCosts(products: Product[], purchases: Trade[], sales: Trade[], from: string, to: string, warehouseId: string) {
  const fallback = new Map(products.map((product) => [product.id, product.cost]));
  const events = [
    ...purchases.map((document) => ({ at: documentDay(document), made: document.createdAt, kind: "purchase" as const, document })),
    ...sales.map((document) => ({ at: documentDay(document), made: document.createdAt, kind: "sale" as const, document })),
  ].sort((left, right) => left.at.localeCompare(right.at) || left.made.localeCompare(right.made) || (left.kind === "purchase" ? -1 : 1));
  const layers = new Map<string, { qty: number; unit: number }[]>();
  const bought = new Map<string, { qty: number; value: number }>();
  let fifo = 0;
  let average = 0;
  for (const event of events) {
    if (event.kind === "purchase") {
      for (const line of event.document.lines) {
        const queue = layers.get(line.productId) ?? [];
        queue.push({ qty: line.qty, unit: line.unitPrice });
        layers.set(line.productId, queue);
        const total = bought.get(line.productId) ?? { qty: 0, value: 0 };
        total.qty += line.qty;
        total.value += line.qty * line.unitPrice;
        bought.set(line.productId, total);
      }
      continue;
    }
    const counted = inRange(event.at, from, to) && (!warehouseId || event.document.warehouseId === warehouseId);
    for (const line of event.document.lines) {
      const queue = layers.get(line.productId) ?? [];
      let need = line.qty;
      let fifoLine = 0;
      while (need > 0.0001 && queue.length > 0) {
        const layer = queue[0];
        const take = Math.min(need, layer.qty);
        fifoLine += take * layer.unit;
        layer.qty -= take;
        need -= take;
        if (layer.qty <= 0.0001) queue.shift();
      }
      const opening = fallback.get(line.productId) ?? 0;
      if (need > 0.0001) fifoLine += need * opening;
      const history = bought.get(line.productId);
      const averageUnit = history && history.qty > 0 ? history.value / history.qty : opening;
      if (counted) {
        fifo += fifoLine;
        average += line.qty * averageUnit;
      }
    }
  }
  return { fifo: round2(fifo), average: round2(average) };
}

function sumAmount(rows: { amount: number }[]) {
  return round2(rows.reduce((sum, row) => sum + row.amount, 0));
}

export function ProfitLossReport() {
  const { t } = useAppearance();
  const access = useAccess();
  const { from, to, warehouseId } = useReportFilters();
  // The cost of what was sold depends on everything bought before it, so this report reads the whole
  // history once and counts the chosen days and warehouse from it.
  const salesQuery = useSales();
  const purchasesQuery = usePurchases();
  const saleReturnsQuery = useReturns("sale");
  const purchaseReturnsQuery = useReturns("purchase");
  const expensesQuery = useExpenses();
  const transactionsQuery = useTransactions();
  const productsQuery = useProducts();
  const queries = [salesQuery, purchasesQuery, saleReturnsQuery, purchaseReturnsQuery, expensesQuery, transactionsQuery, productsQuery];
  const loading = queries.some((query) => query.isPending);
  const error = errorText(queries.find((query) => query.error)?.error ?? null, t("couldNotLoadProfitAndLoss"));

  const report = useMemo(() => {
    const sales = salesQuery.data ?? [];
    const purchases = purchasesQuery.data ?? [];
    const saleReturns = saleReturnsQuery.data ?? [];
    const purchaseReturns = purchaseReturnsQuery.data ?? [];
    const expenses = expensesQuery.data ?? [];
    const transactions = transactionsQuery.data ?? [];
    const products = productsQuery.data ?? [];
    const counts = (day: string, warehouse: string | null) => inRange(day, from, to) && (!warehouseId || warehouse === warehouseId);
    const ownSales = sales.filter((row) => access.canSeeRecord({ module: "sales", warehouseId: row.warehouseId, createdById: row.createdById }));
    const ownPurchases = purchases.filter((row) => access.canSeeRecord({ module: "purchases", warehouseId: row.warehouseId, createdById: row.createdById }));
    const ownSaleReturns = saleReturns.filter((row) => access.canSeeRecord({ module: "sales-return", warehouseId: row.warehouseId, createdById: row.createdById }));
    const ownPurchaseReturns = purchaseReturns.filter((row) =>
      access.canSeeRecord({ module: "purchase-return", warehouseId: row.warehouseId, createdById: row.createdById }),
    );
    const ownExpenses = expenses.filter((row) => access.canSeeRecord({ module: "expenses", warehouseId: row.warehouseId, createdById: row.createdById }));
    const ownTransactions = transactions.filter((row) =>
      access.canSeeRecord({
        module: row.source === "sale" ? "sales" : row.source === "purchase" ? "purchases" : row.source === "sale-return" ? "sales-return" : row.source === "purchase-return" ? "purchase-return" : "expenses",
        warehouseId: row.warehouseId,
        createdById: row.createdById,
      }),
    );
    const rangedSales = from > to ? [] : ownSales.filter((row) => counts(documentDay(row), row.warehouseId));
    const rangedPurchases = from > to ? [] : ownPurchases.filter((row) => counts(documentDay(row), row.warehouseId));
    const rangedSaleReturns = from > to ? [] : ownSaleReturns.filter((row) => counts(dayOf(row.createdAt), row.warehouseId));
    const rangedPurchaseReturns = from > to ? [] : ownPurchaseReturns.filter((row) => counts(dayOf(row.createdAt), row.warehouseId));
    const salesTotal = round2(rangedSales.reduce((sum, row) => sum + row.grandTotal, 0));
    const purchasesTotal = round2(rangedPurchases.reduce((sum, row) => sum + row.grandTotal, 0));
    const salesReturnTotal = round2(rangedSaleReturns.reduce((sum, row) => sum + row.grandTotal, 0));
    const purchasesReturnTotal = round2(rangedPurchaseReturns.reduce((sum, row) => sum + row.grandTotal, 0));
    const expenseTotal = from > to ? 0 : round2(ownExpenses.filter((expense) => !warehouseId || expense.warehouseId === warehouseId).reduce((sum, expense) => sum + expenseAmount(expense, from, to), 0));
    const costs = productCosts(products, ownPurchases, ownSales, from, to, warehouseId);
    const payments = (source: LedgerTransaction["source"]) =>
      from > to ? [] : ownTransactions.filter((row) => row.source === source && counts(dayOf(row.createdAt), row.warehouseId));
    const salesPaid = sumAmount(payments("sale"));
    const purchasesPaid = sumAmount(payments("purchase"));
    const salesReturnPaid = sumAmount(payments("sale-return"));
    const purchasesReturnPaid = sumAmount(payments("purchase-return"));
    const revenue = round2(salesTotal - salesReturnTotal);
    const received = round2(salesPaid + purchasesReturnPaid);
    const sent = round2(purchasesPaid + salesReturnPaid + expenseTotal);
    return {
      salesCount: rangedSales.length,
      salesTotal,
      purchasesCount: rangedPurchases.length,
      purchasesTotal,
      salesReturnCount: rangedSaleReturns.length,
      salesReturnTotal,
      purchasesReturnCount: rangedPurchaseReturns.length,
      purchasesReturnTotal,
      expenseTotal,
      revenue,
      fifo: round2(salesTotal - costs.fifo),
      fifoCost: costs.fifo,
      average: round2(salesTotal - costs.average),
      averageCost: costs.average,
      salesPaid,
      purchasesPaid,
      salesReturnPaid,
      purchasesReturnPaid,
      received,
      sent,
      net: round2(received - sent),
    };
  }, [access, expensesQuery.data, from, productsQuery.data, purchaseReturnsQuery.data, purchasesQuery.data, saleReturnsQuery.data, salesQuery.data, to, transactionsQuery.data, warehouseId]);

  const exportRows = () => [
    [`${t("sales")} (${report.salesCount})`, money(report.salesTotal)],
    [`${t("purchases")} (${report.purchasesCount})`, money(report.purchasesTotal)],
    [`${t("salesReturn")} (${report.salesReturnCount})`, money(report.salesReturnTotal)],
    [`${t("purchasesReturn")} (${report.purchasesReturnCount})`, money(report.purchasesReturnTotal)],
    [t("expenses"), money(report.expenseTotal)],
    [t("revenue"), money(report.revenue)],
    [t("profitNetFifo"), money(report.fifo)],
    [t("profitNetAverage"), money(report.average)],
    [t("paymentsReceived"), money(report.received)],
    [t("paymentsSentLabel"), money(report.sent)],
    [t("paymentsNet"), money(report.net)],
  ];

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <ReportFilterBar />
      <div className="flex flex-wrap justify-end gap-2">
        <ReportExports title={t("profitAndLoss")} headers={[t("item"), t("amount")]} rows={exportRows} />
      </div>
      <div className={`grid gap-4 transition-opacity md:grid-cols-2 xl:grid-cols-3 ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
        <StatCard icon={<SalesIcon />} label={`(${report.salesCount}) ${t("sales")}`} value={money(report.salesTotal)} />
        <StatCard icon={<PurchasesIcon />} label={`(${report.purchasesCount}) ${t("purchases")}`} value={money(report.purchasesTotal)} />
        <StatCard icon={<SalesReturnIcon />} label={`(${report.salesReturnCount}) ${t("salesReturn")}`} value={money(report.salesReturnTotal)} />
        <StatCard icon={<PurchasesReturnIcon />} label={`(${report.purchasesReturnCount}) ${t("purchasesReturn")}`} value={money(report.purchasesReturnTotal)} />
        <StatCard icon={<ExpenseIcon />} label={t("expenses")} value={money(report.expenseTotal)} />
        <StatCard
          icon={<RevenueIcon />}
          label={t("revenue")}
          value={money(report.revenue)}
          note={`(${money(report.salesTotal)} ${t("sales")}) - (${money(report.salesReturnTotal)} ${t("salesReturn")})`}
        />
        <StatCard
          icon={<ProfitIcon />}
          label={t("profitNetFifo")}
          value={money(report.fifo)}
          note={`(${money(report.salesTotal)} ${t("sales")}) - (${money(report.fifoCost)} ${t("productCost")})`}
        />
        <StatCard
          icon={<ProfitIcon />}
          label={t("profitNetAverage")}
          value={money(report.average)}
          note={`(${money(report.salesTotal)} ${t("sales")}) - (${money(report.averageCost)} ${t("productCost")})`}
        />
        <StatCard
          icon={<PaymentIcon />}
          label={t("paymentsReceived")}
          value={money(report.received)}
          note={`(${money(report.salesPaid)} ${t("sales")} + ${money(report.purchasesReturnPaid)} ${t("purchaseReturnLower")})`}
        />
        <StatCard
          icon={<PaymentIcon />}
          label={t("paymentsSentLabel")}
          value={money(report.sent)}
          note={`(${money(report.purchasesPaid)} ${t("purchases")} + ${money(report.salesReturnPaid)} ${t("saleReturnLower")}) + ${money(report.expenseTotal)} ${t("expenses")}`}
        />
        <StatCard
          icon={<ProfitIcon />}
          label={t("paymentsNet")}
          value={money(report.net)}
          note={`(${money(report.received)} ${t("received")} - ${money(report.sent)} ${t("chartSent")})`}
        />
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, note }: { icon: ReactNode; label: string; value: string; note?: string }) {
  return (
    <article className="overflow-hidden rounded-md border border-[#ececec] bg-white">
      <div className="flex flex-col items-center gap-1 px-4 py-6 text-center text-[var(--theme)]">
        <span className="text-[#b9a6ff]">{icon}</span>
        <p className="text-sm">{label}</p>
        <p className="text-lg font-semibold">{value}</p>
      </div>
      {note ? <p className="bg-[#f6f6f6] px-3 py-2 text-center text-[11px] text-zinc-400">{note}</p> : null}
    </article>
  );
}

function RevenueIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M4 18V6" />
      <path d="M4 18h16" />
      <path d="M8 14l3-4 3 2 4-6" />
    </svg>
  );
}

function PaymentIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 10h18" />
      <path d="M7 15h4" />
    </svg>
  );
}
