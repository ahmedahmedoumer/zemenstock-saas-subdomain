"use client";

import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DataTable, type DataColumn } from "@/components/data-table";
import { DateRange } from "@/components/date-range";
import { FilterSelect } from "@/components/filter-select";
import { Button } from "@/components/ui/button";
import { PaymentReport, paymentReports, type PaymentReportId } from "@/components/payment-report";
import { ProfitLossReport } from "@/components/profit-loss-report";
import { QuantityAlertReport } from "@/components/quantity-alert-report";
import { StockReport } from "@/components/stock-report";
import { WarehouseReport } from "@/components/warehouse-report";
import {
  DashboardReport,
  Person,
  Product,
  Trade,
  Warehouse,
  money,
} from "@/lib/api";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { toAppPath } from "@/lib/telegram";
import { errorText, useDashboard, usePeople, useProducts, usePurchases, useSales, useWarehouses } from "@/lib/queries";

const options = [
  { id: "profit", labelKey: "profitAndLoss" },
  { id: "alerts", labelKey: "productQuantityAlerts" },
  { id: "warehouse", labelKey: "warehouseReport" },
  { id: "stock", labelKey: "stockReportTitle" },
  { id: "product", labelKey: "productReport" },
  { id: "sale", labelKey: "saleReport" },
  { id: "product-sales", labelKey: "productSalesReport" },
  { id: "purchase", labelKey: "purchaseReport" },
  { id: "product-purchases", labelKey: "productPurchasesReport" },
  { id: "expired", labelKey: "expiredProductsReport" },
  { id: "customer", labelKey: "customerReport" },
  { id: "supplier", labelKey: "supplierReport" },
  { id: "top-products", labelKey: "topSellingProducts" },
  { id: "best-customers", labelKey: "bestCustomers" },
] as const;

type ReportId = (typeof options)[number]["id"];
type ActiveReport = ReportId | PaymentReportId;

type Row = Record<string, string | number>;

function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function localDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return isoDate(date);
}

function defaultReportRange() {
  const today = new Date();
  return { from: `${today.getFullYear()}-01-01`, to: isoDate(today) };
}

const defaultReport: ActiveReport = "pay-purchase";

function isReport(value: string): value is ActiveReport {
  return options.some((option) => option.id === value) || paymentReports.some((option) => option.id === value);
}

export function ReportsView() {
  const { t } = useAppearance();
  const access = useAccess();
  const router = useRouter();
  const params = useParams<{ report?: string }>();
  const pathReport = toAppPath(usePathname()).match(/^\/reports\/([^/]+)/)?.[1] ?? "";
  const report = typeof params.report === "string" && params.report ? params.report : pathReport;
  const active: ActiveReport = isReport(report) ? report : defaultReport;

  useEffect(() => {
    if (!isReport(report)) router.replace(`/reports/${defaultReport}`);
  }, [report, router]);

  function openReport(id: ActiveReport) {
    router.push(`/reports/${id}`);
  }
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  useEffect(() => {
    const range = defaultReportRange();
    setFrom(range.from);
    setTo(range.to);
  }, []);
  const productsQuery = useProducts();
  const salesQuery = useSales();
  const purchasesQuery = usePurchases();
  const peopleQuery = usePeople();
  const warehousesQuery = useWarehouses();
  const rangeError = from > to ? t("dateRangeFromInvalid") : null;
  const scope = access.dashboardScope();
  const dashboardQuery = useDashboard(
    { from, to, actorId: scope.actorId, warehouseIds: scope.warehouseIds, includeProfit: scope.includeProfit },
    access.ready && !rangeError && Boolean(from && to),
  );
  const products = (productsQuery.data ?? []).filter((product) =>
    access.canSeeRecord({ module: "products", warehouseId: product.warehouseId, warehouseIds: product.stocks.map((stock) => stock.warehouseId), shared: true }),
  );
  const sales = (salesQuery.data ?? []).filter((document) =>
    access.canSeeRecord({ module: "sales", warehouseId: document.warehouseId, createdById: document.createdById }),
  );
  const purchases = (purchasesQuery.data ?? []).filter((document) =>
    access.canSeeRecord({ module: "purchases", warehouseId: document.warehouseId, createdById: document.createdById }),
  );
  const people = peopleQuery.data ?? [];
  const warehouses = (warehousesQuery.data ?? []).filter((warehouse) => access.allowsWarehouse(warehouse.id));
  const dashboard = dashboardQuery.data ?? null;
  const loading = productsQuery.isPending || salesQuery.isPending || purchasesQuery.isPending || peopleQuery.isPending || warehousesQuery.isPending;
  const error =
    rangeError ??
    errorText(productsQuery.error, t("couldNotLoadReports")) ??
    errorText(salesQuery.error, t("couldNotLoadReports")) ??
    errorText(dashboardQuery.error, t("couldNotLoadProfitReport"));

  const rangedSales = useMemo(
    () => (from > to ? [] : sales.filter((sale) => inRange(sale.createdAt, from, to))),
    [sales, from, to],
  );
  const rangedPurchases = useMemo(
    () => (from > to ? [] : purchases.filter((purchase) => inRange(purchase.createdAt, from, to))),
    [purchases, from, to],
  );
  const paymentActive = paymentReports.some((item) => item.id === active);
  const reportActive = active as ReportId;
  const table = useMemo(
    () =>
      paymentActive
        ? { rows: [], columns: [], empty: "" }
        : buildReport(reportActive, { products, sales: rangedSales, purchases: rangedPurchases, people, warehouses, dashboard }, t),
    [dashboard, paymentActive, people, products, purchases, rangedPurchases, rangedSales, reportActive, t, warehouses],
  );
  const activeReportOption = options.find((option) => option.id === active);
  const paymentReportOption = paymentReports.find((option) => option.id === active);
  const title = activeReportOption ? t(activeReportOption.labelKey) : paymentReportOption ? t(paymentReportOption.labelKey) : t("report");

  return (
    <div className="flex flex-col gap-4">
      <div className="md:hidden">
        <FilterSelect
          label={t("report")}
          value={active}
          onValueChange={(id) => {
            if (isReport(id)) openReport(id);
          }}
          options={[
            ...paymentReports.map((option) => ({ value: option.id, label: t(option.labelKey) })),
            ...options.filter((option) => option.id !== "profit" || access.can("profit", "view")).map((option) => ({ value: option.id, label: t(option.labelKey) })),
          ]}
        />
      </div>
      <div className="min-w-0 space-y-3">
        {error ? <p className="text-sm text-rose-500">{error}</p> : null}
        {active === "profit" && !access.can("profit", "view") ? (
          <NotAuthorized />
        ) : paymentActive ? (
          <PaymentReport reportId={active as PaymentReportId} />
        ) : active === "profit" ? (
          <ProfitLossReport />
        ) : active === "alerts" ? (
          <QuantityAlertReport products={products} warehouses={warehouses} loading={loading} />
        ) : active === "warehouse" ? (
          <WarehouseReport />
        ) : active === "stock" ? (
          <StockReport products={products} warehouses={warehouses} loading={loading} />
        ) : (
          <>
        <div className="flex flex-col gap-3 rounded-lg border border-[#ececec] bg-white p-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full sm:w-auto"
            onClick={() => {
              const range = defaultReportRange();
              setFrom(range.from);
              setTo(range.to);
            }}
          >
            {t("resetDates")}
          </Button>
        </div>
        <DataTable
          key={active}
          title={title}
          rows={loading ? [] : table.rows}
          minWidth={640}
          getRowId={(row) => String(row.id)}
          searchText={(row) => Object.values(row).join(" ")}
          searchPlaceholder={t("searchTopic").replace("{topic}", title)}
          empty={loading ? t("loading") : table.empty}
          columns={table.columns}
        />
          </>
        )}
      </div>
    </div>
  );
}

function inRange(createdAt: string, from: string, to: string) {
  const day = localDay(createdAt);
  return day >= from && day <= to;
}

function buildReport(
  active: ReportId,
  data: {
    products: Product[];
    sales: Trade[];
    purchases: Trade[];
    people: Person[];
    warehouses: Warehouse[];
    dashboard: DashboardReport | null;
  },
  t: (key: string) => string,
): { rows: Row[]; columns: DataColumn<Row>[]; empty: string } {
  if (active === "profit") {
    const report = data.dashboard;
    return textTable(
      t,
      [
        { id: "sales", label: t("sales"), amount: report?.sales ?? 0 },
        { id: "purchases", label: t("purchases"), amount: report?.purchases ?? 0 },
        { id: "expenses", label: t("expenses"), amount: report?.expenses ?? 0 },
        { id: "profit", label: t("profit"), amount: report?.profit ?? 0 },
      ].map((row) => ({ id: row.id, item: row.label, amount: money(row.amount) })),
      [
        ["item", "item"],
        ["amount", "amount"],
      ],
      t("noProfitFigures"),
    );
  }
  if (active === "alerts") {
    return textTable(
      t,
      data.products.flatMap((product) => {
        const lines = product.stocks.filter((stock) => stock.tracked && stock.stockAlert != null && stock.qty <= (stock.stockAlert ?? 0));
        if (lines.length) {
          return lines.map((stock) => ({
            id: `${product.id}-${stock.warehouseId}`,
            product: product.name,
            code: product.code,
            quantity: stock.qty.toFixed(2),
            alert: (stock.stockAlert ?? 0).toFixed(2),
          }));
        }
        if (product.stockAlert != null && product.totalQty <= product.stockAlert) {
          return [{ id: product.id, product: product.name, code: product.code, quantity: product.totalQty.toFixed(2), alert: product.stockAlert.toFixed(2) }];
        }
        return [];
      }),
      [
        ["product", "product"],
        ["code", "code"],
        ["quantity", "quantity"],
        ["alert", "alert"],
      ],
      t("noProductsAtAlertQuantity"),
    );
  }
  if (active === "warehouse") {
    return textTable(
      t,
      data.warehouses.map((warehouse) => {
        const stocks = data.products.flatMap((product) => product.stocks.filter((stock) => stock.warehouseId === warehouse.id));
        const qty = stocks.reduce((sum, stock) => sum + stock.qty, 0);
        return { id: warehouse.id, warehouse: warehouse.name, products: String(stocks.filter((stock) => stock.qty > 0).length), quantity: qty.toFixed(2) };
      }),
      [
        ["warehouse", "warehouse"],
        ["products", "products"],
        ["quantity", "quantity"],
      ],
      t("noWarehousesYet"),
    );
  }
  if (active === "stock") {
    return textTable(
      t,
      data.products.flatMap((product) =>
        product.stocks.map((stock) => ({
          id: `${product.id}-${stock.warehouseId}`,
          product: product.name,
          code: product.code,
          warehouse: stock.warehouseName,
          quantity: stock.qty.toFixed(2),
        })),
      ),
      [
        ["product", "product"],
        ["code", "code"],
        ["warehouse", "warehouse"],
        ["quantity", "quantity"],
      ],
      t("noStockRecordsYet"),
    );
  }
  if (active === "product") {
    return textTable(
      t,
      data.products.map((product) => ({
        id: product.id,
        product: product.name,
        code: product.code,
        category: product.category ?? "—",
        brand: product.brand ?? "—",
        price: money(product.price),
        quantity: product.totalQty.toFixed(2),
      })),
      [
        ["product", "product"],
        ["code", "code"],
        ["category", "category"],
        ["brand", "brand"],
        ["price", "price"],
        ["quantity", "quantity"],
      ],
      t("noProductsYet"),
    );
  }
  if (active === "sale") return tradeTable(t, data.sales, "customer", t("noSalesInDateRange"));
  if (active === "purchase") return tradeTable(t, data.purchases, "supplier", t("noPurchasesInDateRange"));
  if (active === "product-sales") return lineTable(t, data.sales, t("noProductSalesInDateRange"));
  if (active === "product-purchases") return lineTable(t, data.purchases, t("noProductPurchasesInDateRange"));
  if (active === "expired") {
    return textTable(t, [], [["product", "product"], ["code", "code"], ["expiry", "expiry"]], t("noExpiredProducts"));
  }
  if (active === "customer" || active === "supplier") {
    const role = active === "customer" ? "customer" : "supplier";
    return textTable(
      t,
      data.people
        .filter((person) => person.role === role)
        .map((person) => ({
          id: person.id,
          name: person.name,
          phone: person.phone ?? "—",
          email: person.email ?? "—",
          due: money(person.due),
        })),
      [
        ["name", "name"],
        ["phone", "phone"],
        ["email", "email"],
        ["due", "due"],
      ],
      active === "customer" ? t("noCustomersYet") : t("noSuppliersYet"),
    );
  }
  if (active === "top-products") {
    const totals = new Map<string, { id: string; name: string; qty: number; amount: number }>();
    for (const sale of data.sales) {
      for (const line of sale.lines) {
        const current = totals.get(line.productId) ?? { id: line.productId, name: line.productName, qty: 0, amount: 0 };
        current.qty += line.qty;
        current.amount += line.lineTotal;
        totals.set(line.productId, current);
      }
    }
    return textTable(
      t,
      [...totals.values()]
        .sort((left, right) => right.qty - left.qty)
        .map((row) => ({ id: row.id, product: row.name, quantity: row.qty.toFixed(2), amount: money(row.amount) })),
      [
        ["product", "product"],
        ["quantity", "quantity"],
        ["amount", "amount"],
      ],
      t("noProductsSoldInDateRange"),
    );
  }
  const customers = new Map<string, { id: string; name: string; amount: number }>();
  for (const sale of data.sales) {
    const current = customers.get(sale.partyId) ?? { id: sale.partyId, name: sale.partyName, amount: 0 };
    current.amount += sale.grandTotal;
    customers.set(sale.partyId, current);
  }
  return textTable(
    t,
    [...customers.values()]
      .sort((left, right) => right.amount - left.amount)
      .map((row) => ({ id: row.id, customer: row.name, amount: money(row.amount) })),
    [
      ["customer", "customer"],
      ["amount", "amount"],
    ],
    t("noCustomerSalesInDateRange"),
  );
}

function tradeTable(t: (key: string) => string, rows: Trade[], party: "customer" | "supplier", empty: string) {
  return textTable(
    t,
    rows.map((row) => ({
      id: row.id,
      date: row.createdAt.slice(0, 10),
      reference: row.reference,
      party: row.partyName,
      warehouse: row.warehouseName,
      total: money(row.grandTotal),
      due: money(row.due),
    })),
    [
      ["date", "date"],
      ["reference", "reference"],
      ["party", party],
      ["warehouse", "warehouse"],
      ["total", "total"],
      ["due", "due"],
    ],
    empty,
  );
}

function lineTable(t: (key: string) => string, rows: Trade[], empty: string) {
  return textTable(
    t,
    rows.flatMap((row) =>
      row.lines.map((line) => ({
        id: `${row.id}-${line.key}`,
        date: row.createdAt.slice(0, 10),
        reference: row.reference,
        product: line.productName,
        quantity: line.qty.toFixed(2),
        price: money(line.unitPrice),
        total: money(line.lineTotal),
      })),
    ),
    [
      ["date", "date"],
      ["reference", "reference"],
      ["product", "product"],
      ["quantity", "quantity"],
      ["price", "price"],
      ["total", "total"],
    ],
    empty,
  );
}

function textTable(t: (key: string) => string, rows: Row[], columns: [string, string][], empty: string) {
  return {
    rows,
    empty,
    columns: columns.map(([id, headerKey]) => ({
      id,
      header: t(headerKey),
      sortable: true,
      sortValue: (row: Row) => row[id] ?? "",
      cell: (row: Row) => row[id],
    })),
  };
}
