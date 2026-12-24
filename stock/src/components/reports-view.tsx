"use client";

import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { DataTable, type DataColumn } from "@/components/data-table";
import { FilterSelect } from "@/components/filter-select";
import { PaymentReport, paymentReports, type PaymentReportId } from "@/components/payment-report";
import { ReportExports, ReportFilterBar } from "@/components/report-filters";
import { ProfitLossReport } from "@/components/profit-loss-report";
import { QuantityAlertReport } from "@/components/quantity-alert-report";
import { StockReport } from "@/components/stock-report";
import { WarehouseReport } from "@/components/warehouse-report";
import {
  Person,
  Product,
  Trade,
  money,
} from "@/lib/api";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { toAppPath } from "@/lib/telegram";
import { documentDay, useReportFilters } from "@/lib/report-range";
import { errorText, usePeople, useProducts, usePurchases, useSales } from "@/lib/queries";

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
  const filters = useReportFilters();
  const range = { from: filters.from, to: filters.to, warehouseId: filters.warehouseId };
  const needs = needsOf(active);
  const productsQuery = useProducts(needs.includes("products"));
  const salesQuery = useSales(needs.includes("sales") && filters.ready, range);
  const purchasesQuery = usePurchases(needs.includes("purchases") && filters.ready, range);
  const peopleQuery = usePeople(undefined, needs.includes("people"));
  const products = useMemo(
    () =>
      (productsQuery.data ?? []).filter((product) =>
        access.canSeeRecord({ module: "products", warehouseId: product.warehouseId, warehouseIds: product.stocks.map((stock) => stock.warehouseId), shared: true }),
      ),
    [access, productsQuery.data],
  );
  const sales = useMemo(
    () => (salesQuery.data ?? []).filter((row) => access.canSeeRecord({ module: "sales", warehouseId: row.warehouseId, createdById: row.createdById })),
    [access, salesQuery.data],
  );
  const purchases = useMemo(
    () => (purchasesQuery.data ?? []).filter((row) => access.canSeeRecord({ module: "purchases", warehouseId: row.warehouseId, createdById: row.createdById })),
    [access, purchasesQuery.data],
  );
  const people = useMemo(() => peopleQuery.data ?? [], [peopleQuery.data]);
  const loading = [
    needs.includes("products") && productsQuery.isPending,
    needs.includes("sales") && salesQuery.isPending,
    needs.includes("purchases") && purchasesQuery.isPending,
    needs.includes("people") && peopleQuery.isPending,
  ].some(Boolean);
  const error =
    errorText(productsQuery.error, t("couldNotLoadReports")) ??
    errorText(salesQuery.error, t("couldNotLoadReports")) ??
    errorText(purchasesQuery.error, t("couldNotLoadReports")) ??
    errorText(peopleQuery.error, t("couldNotLoadReports"));

  const paymentActive = paymentReports.some((item) => item.id === active);
  const reportActive = active as ReportId;
  const table = useMemo(
    () =>
      paymentActive || ownPage.has(active)
        ? { rows: [], columns: [], empty: "", exportRows: () => [] }
        : buildReport(reportActive, { products, sales, purchases, people, warehouseId: filters.warehouseId }, t),
    [active, filters.warehouseId, paymentActive, people, products, purchases, reportActive, sales, t],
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
          <QuantityAlertReport products={products} loading={loading} />
        ) : active === "warehouse" ? (
          <WarehouseReport />
        ) : active === "stock" ? (
          <StockReport products={products} loading={loading} />
        ) : (
          <>
            <ReportFilterBar />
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
          toolbar={(rows) => (
            <ReportExports title={title} headers={table.columns.map((column) => String(column.header))} rows={() => table.exportRows(rows)} />
          )}
        />
          </>
        )}
      </div>
    </div>
  );
}

/** Reports that load and draw everything themselves. */
const ownPage = new Set<ActiveReport>(["profit", "warehouse", "stock", "alerts"]);

type Source = "products" | "sales" | "purchases" | "people";

/** What each report reads, so opening one does not download the lists of all the others. */
function needsOf(active: ActiveReport): Source[] {
  if (active === "alerts" || active === "stock") return ["products"];
  if (active === "product") return ["products", "sales", "purchases"];
  if (active === "sale" || active === "product-sales" || active === "top-products" || active === "best-customers") return ["sales"];
  if (active === "purchase" || active === "product-purchases") return ["purchases"];
  if (active === "customer") return ["people", "sales"];
  if (active === "supplier") return ["people", "purchases"];
  return [];
}

function lineTotals(documents: Trade[]) {
  const totals = new Map<string, { qty: number; amount: number }>();
  for (const line of documents.flatMap((document) => document.lines)) {
    const current = totals.get(line.productId) ?? { qty: 0, amount: 0 };
    current.qty += line.qty;
    current.amount += line.lineTotal;
    totals.set(line.productId, current);
  }
  return totals;
}

function buildReport(
  active: ReportId,
  data: {
    products: Product[];
    sales: Trade[];
    purchases: Trade[];
    people: Person[];
    warehouseId: string;
  },
  t: (key: string) => string,
): { rows: Row[]; columns: DataColumn<Row>[]; empty: string; exportRows: (rows: Row[]) => string[][] } {
  if (active === "product") {
    const sold = lineTotals(data.sales);
    const bought = lineTotals(data.purchases);
    return textTable(
      t,
      data.products
        .filter((product) => !data.warehouseId || product.stocks.some((stock) => stock.warehouseId === data.warehouseId))
        .map((product) => ({
          id: product.id,
          product: product.name,
          code: product.code,
          category: product.category ?? "—",
          brand: product.brand ?? "—",
          price: money(product.price),
          bought: (bought.get(product.id)?.qty ?? 0).toFixed(2),
          sold: (sold.get(product.id)?.qty ?? 0).toFixed(2),
          amount: money(sold.get(product.id)?.amount ?? 0),
          quantity: (data.warehouseId
            ? (product.stocks.find((stock) => stock.warehouseId === data.warehouseId)?.qty ?? 0)
            : product.totalQty
          ).toFixed(2),
        })),
      [
        ["product", "product"],
        ["code", "code"],
        ["category", "category"],
        ["brand", "brand"],
        ["price", "price"],
        ["bought", "purchasedQuantity"],
        ["sold", "soldQuantity"],
        ["amount", "soldAmount"],
        ["quantity", "currentStock"],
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
    const totals = new Map<string, { count: number; amount: number }>();
    for (const document of active === "customer" ? data.sales : data.purchases) {
      const current = totals.get(document.partyId) ?? { count: 0, amount: 0 };
      current.count += 1;
      current.amount += document.grandTotal;
      totals.set(document.partyId, current);
    }
    return textTable(
      t,
      data.people
        .filter((person) => person.role === role)
        .map((person) => ({
          id: person.id,
          name: person.name,
          phone: person.phone ?? "—",
          email: person.email ?? "—",
          count: totals.get(person.id)?.count ?? 0,
          amount: money(totals.get(person.id)?.amount ?? 0),
          due: money(person.due),
        })),
      [
        ["name", "name"],
        ["phone", "phone"],
        ["email", "email"],
        ["count", "documentsCount"],
        ["amount", "total"],
        ["due", "currentDue"],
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
      date: documentDay(row),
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
        date: documentDay(row),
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
    exportRows: (shown: Row[]) => shown.map((row) => columns.map(([id]) => String(row[id] ?? ""))),
    columns: columns.map(([id, headerKey]) => ({
      id,
      header: t(headerKey),
      sortable: true,
      sortValue: (row: Row) => sortable(row[id] ?? ""),
      cell: (row: Row) => row[id],
    })),
  };
}

/** Money and quantities are shown as text, and still have to sort as numbers. */
function sortable(value: string | number) {
  if (typeof value === "number") return value;
  const plain = value.replace(/[$,]/g, "");
  return plain && !Number.isNaN(Number(plain)) ? Number(plain) : value;
}
