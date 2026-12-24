"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  CartIcon,
  CartPlusIcon,
  ExpenseIcon,
  ProfitIcon,
  ReturnInIcon,
  ReturnOutIcon,
} from "@/components/icons";
import { DataTable } from "@/components/data-table";
import { DateRange } from "@/components/date-range";
import { FilterSelect } from "@/components/filter-select";
import { Button } from "@/components/ui/button";
import {
  DashboardPoint,
  DashboardReport,
  PaymentStatus,
  Product,
  money,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { errorText, useDashboard, useProducts, useWarehouses } from "@/lib/queries";

const pieColors = ["var(--theme)", "var(--blue)", "var(--green)", "#e39b2b", "var(--red)"];

const statTones = {
  green: "bg-[color-mix(in_srgb,var(--green)_14%,white)] text-[var(--green)]",
  blue: "bg-[color-mix(in_srgb,var(--blue)_14%,white)] text-[var(--blue)]",
  amber: "bg-[color-mix(in_srgb,#e39b2b_18%,white)] text-[#c4841d]",
  theme: "bg-[color-mix(in_srgb,var(--theme)_14%,white)] text-[var(--theme)]",
  red: "bg-[color-mix(in_srgb,var(--red)_12%,white)] text-[var(--red)]",
} as const;

function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function defaultRange() {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - 6);
  return { from: isoDate(from), to: isoDate(to) };
}

const emptyReport: DashboardReport = {
  from: "",
  to: "",
  sales: 0,
  purchases: 0,
  salesReturn: 0,
  purchasesReturn: 0,
  expenses: 0,
  profit: 0,
  series: [],
  topProducts: [],
  topCustomers: [],
  recentSales: [],
};

export function DashboardView() {
  const { t } = useAppearance();
  const access = useAccess();
  const scope = access.dashboardScope();
  const [warehouseId, setWarehouseId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  useEffect(() => {
    const range = defaultRange();
    setFrom(range.from);
    setTo(range.to);
  }, []);
  const rangeError = from > to ? t("dateRangeStartInvalid") : null;
  const warehousesQuery = useWarehouses();
  const productsQuery = useProducts();
  const reportQuery = useDashboard(
    { from, to, warehouseId: warehouseId || undefined, actorId: scope.actorId, warehouseIds: scope.warehouseIds, includeProfit: scope.includeProfit },
    access.ready && !rangeError && Boolean(from && to),
  );
  const warehouses = (warehousesQuery.data ?? []).filter((warehouse) => access.allowsWarehouse(warehouse.id));
  const products = productsQuery.data ?? [];
  const report = reportQuery.data ?? emptyReport;
  const loaded = reportQuery.isFetched || Boolean(rangeError);
  const error =
    rangeError ??
    errorText(reportQuery.error, t("couldNotLoadDashboard")) ??
    errorText(warehousesQuery.error, t("couldNotLoadDashboard")) ??
    errorText(productsQuery.error, t("couldNotLoadDashboard"));

  const alerts = useMemo(() => {
    return products
      .filter((product) => access.allowsWarehouse(product.warehouseId) || product.stocks.some((stock) => access.allowsWarehouse(stock.warehouseId)))
      .filter((product) => isLowStock(product, warehouseId))
      .sort((left, right) => quantityOf(left, warehouseId) - quantityOf(right, warehouseId))
      .slice(0, 5);
  }, [access, products, warehouseId]);

  const stats = [
    { label: t("sales"), value: report.sales, icon: CartIcon, href: access.canOpen("sales") ? "/sales" : "", tone: "green" as const },
    { label: t("purchases"), value: report.purchases, icon: CartPlusIcon, href: access.canOpen("purchases") ? "/purchases" : "", tone: "blue" as const },
    { label: t("salesReturn"), value: report.salesReturn, icon: ReturnOutIcon, href: access.canOpen("sales-return") ? "/sales-return" : "", tone: "amber" as const },
    { label: t("purchasesReturn"), value: report.purchasesReturn, icon: ReturnInIcon, href: access.canOpen("purchase-return") ? "/purchases-return" : "", tone: "theme" as const },
    ...(access.can("profit", "view") ? [{ label: t("profit"), value: report.profit, icon: ProfitIcon, href: "", tone: "green" as const }] : []),
    { label: t("expenses"), value: report.expenses, icon: ExpenseIcon, href: access.canOpen("expenses") ? "/expenses" : "", tone: "red" as const },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <FilterSelect
          label={t("filterByWarehouse")}
          value={warehouseId}
          onValueChange={setWarehouseId}
          emptyLabel={t("chooseWarehouse")}
          placeholder={t("chooseWarehouse")}
          className="w-full lg:max-w-xs"
          options={warehouses.map((warehouse) => ({ value: warehouse.id, label: warehouse.name }))}
        />
        <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-end lg:max-w-xl">
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs text-zinc-400 sm:text-sm">{t("filterByDate")}</p>
            <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
          </div>
          <Button
            type="button"
            title={t("resetFilters")}
            aria-label={t("resetFilters")}
            onClick={() => {
              const range = defaultRange();
              setWarehouseId("");
              setFrom(range.from);
              setTo(range.to);
            }}
            className="h-10 w-full shrink-0 bg-[var(--theme)] text-white hover:bg-[color-mix(in_srgb,var(--theme)_85%,black)] sm:w-10"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
            </svg>
            <span className="sm:sr-only">{t("reset")}</span>
          </Button>
        </div>
      </div>

      {error ? <p className="text-sm text-rose-500">{error}</p> : null}

      <div className="stat-grid grid grid-cols-2 gap-3 xl:grid-cols-3">
        {stats.map((stat) => {
          const className =
            "group flex items-center gap-3 rounded-2xl border border-[#eef0f6] bg-white px-3 py-3 shadow-[0_8px_24px_rgba(15,23,42,0.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(15,23,42,0.08)] sm:gap-4 sm:px-5 sm:py-4";
          const body = (
            <>
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-2xl transition duration-200 group-hover:scale-105 sm:size-12 [&_svg]:h-5 [&_svg]:w-5 sm:[&_svg]:h-7 sm:[&_svg]:w-7 ${statTones[stat.tone]}`}>
                <stat.icon />
              </span>
              <div className="min-w-0">
                <p className="text-sm text-zinc-500">{stat.label}</p>
                <p className="mt-0.5 truncate text-base font-semibold tabular-nums text-zinc-800 sm:text-xl">{money(stat.value)}</p>
              </div>
              {stat.href ? (
                <span aria-hidden className="ml-auto text-lg text-zinc-300 transition group-hover:text-[var(--theme)]">
                  ›
                </span>
              ) : null}
            </>
          );
          return stat.href ? (
            <Link key={stat.label} href={stat.href} className={className}>
              {body}
            </Link>
          ) : (
            <article key={stat.label} className={className}>
              {body}
            </article>
          );
        })}
      </div>

      <div className="wide-grid grid gap-4 xl:grid-cols-3">
        <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-5 xl:col-span-2">
          <h2 className="mb-4 font-semibold text-zinc-800">{t("salesAndPurchases")}</h2>
          <WeekChart series={report.series} />
        </section>
        <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-5">
          <h2 className="mb-2 font-semibold text-zinc-800">{t("top5SellingProducts")}</h2>
          <SharePie items={report.topProducts.map((item) => ({ id: item.id, name: item.name, amount: item.amount }))} />
        </section>
      </div>

      <div className="wide-grid grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <DataTable
            title={t("stockAlert")}
            rows={loaded ? alerts : []}
            paginated={false}
            getRowId={(product) => product.id}
            searchText={(product) =>
              `${product.code} ${product.name} ${product.stocks.map((stock) => stock.warehouseName).join(" ")}`
            }
            empty={loaded ? t("noProductsAtStockAlert") : t("loadingStockAlerts")}
            columns={[
              { id: "code", header: t("code"), card: "hide", sortable: true, sortValue: (product) => product.code, cell: (product) => product.code },
              { id: "product", header: t("product"), card: "title", sortable: true, sortValue: (product) => product.name, cell: (product) => product.name },
              {
                id: "warehouse",
                header: t("warehouse"),
                card: "detail",
                sortable: true,
                sortValue: (product) => product.stocks.map((stock) => stock.warehouseName).join(", "),
                cell: (product) =>
                  product.stocks
                    .filter((stock) => stock.tracked && (!warehouseId || stock.warehouseId === warehouseId))
                    .map((stock) => stock.warehouseName)
                    .join(", ") || "—",
              },
              {
                id: "quantity",
                header: t("quantity"),
                card: "value",
                sortable: true,
                sortValue: (product) => quantityOf(product, warehouseId),
                cell: (product) => quantityOf(product, warehouseId).toFixed(2),
              },
              {
                id: "alert",
                header: t("alertQuantity"),
                card: "hide",
                sortable: true,
                sortValue: (product) => alertLevel(product, warehouseId) ?? 0,
                cell: (product) => <span className="font-medium text-rose-500">{alertLevel(product, warehouseId) ?? "—"}</span>,
              },
              {
                id: "reorder",
                header: t("action"),
                card: "action",
                cell: (product) =>
                  access.can("sales", "create") ? (
                    <Link
                      href={`/sales/new?product=${encodeURIComponent(product.id)}${warehouseId ? `&warehouse=${encodeURIComponent(warehouseId)}` : ""}`}
                      className="text-sm font-semibold text-[var(--theme)] hover:underline"
                    >
                      Reorder
                    </Link>
                  ) : (
                    "—"
                  ),
              },
            ]}
          />
        </div>
        <DataTable
          title={t("top5SellingProducts")}
          rows={report.topProducts}
          paginated={false}
          minWidth={420}
          getRowId={(item) => item.id}
          searchText={(item) => item.name}
          empty={t("noSalesInPeriod")}
          columns={[
            { id: "product", header: t("product"), sortable: true, sortValue: (item) => item.name, cell: (item) => item.name },
            { id: "sales", header: t("totalSales"), sortable: true, sortValue: (item) => item.qty, cell: (item) => item.qty },
            {
              id: "amount",
              header: t("totalAmount"),
              sortable: true,
              sortValue: (item) => item.amount,
              cell: (item) => money(item.amount),
            },
          ]}
        />
      </div>

      <div className="wide-grid grid gap-4 xl:grid-cols-3">
        <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-5 xl:col-span-2">
          <h2 className="mb-4 font-semibold text-zinc-800">{t("paymentSentAndReceived")}</h2>
          <PaymentChart series={report.series} />
        </section>
        <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-5">
          <div className="mb-2 flex items-start justify-between">
            <h2 className="font-semibold text-zinc-800">{t("top5Customers")}</h2>
            <span className="flex size-10 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--theme)_14%,white)] text-[var(--theme)]">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="9" cy="9" r="2.2" />
                <circle cx="16" cy="10" r="1.7" />
                <path d="M4.8 18c.4-2.2 1.8-3.4 3.8-3.4s3.4 1.2 3.8 3.4" />
                <path d="M13.2 18c.3-1.5 1.2-2.4 2.6-2.4 1.2 0 2.2.8 2.6 2.4" />
              </svg>
            </span>
          </div>
          <SharePie items={report.topCustomers} />
        </section>
      </div>

      <DataTable
        title={t("recentSales")}
        rows={report.recentSales}
        paginated={false}
        minWidth={860}
        getRowId={(sale) => sale.id}
        searchText={(sale) => `${sale.reference} ${sale.customer} ${sale.warehouse}`}
        empty={t("noSalesInPeriod")}
        columns={[
          { id: "reference", header: t("reference"), card: "title", sortable: true, sortValue: (sale) => sale.reference, cell: (sale) => sale.reference },
          { id: "customer", header: t("customer"), card: "detail", sortable: true, sortValue: (sale) => sale.customer, cell: (sale) => sale.customer },
          { id: "warehouse", header: t("warehouse"), card: "hide", sortable: true, sortValue: (sale) => sale.warehouse, cell: (sale) => sale.warehouse },
          {
            id: "status",
            header: t("status"),
            card: "hide",
            sortable: true,
            sortValue: () => t("completed"),
            cell: () => (
              <span className="inline-flex rounded-md border border-[color-mix(in_srgb,var(--green)_35%,white)] bg-[color-mix(in_srgb,var(--green)_10%,white)] px-2.5 py-1 text-xs font-medium text-[var(--green)]">
                {t("completed")}
              </span>
            ),
          },
          { id: "total", header: t("grandTotal"), card: "value", sortable: true, sortValue: (sale) => sale.total, cell: (sale) => money(sale.total) },
          { id: "paid", header: t("paid"), card: "hide", sortable: true, sortValue: (sale) => sale.paid, cell: (sale) => money(sale.paid) },
          { id: "due", header: t("due"), card: "hide", sortable: true, sortValue: (sale) => sale.due, cell: (sale) => money(sale.due) },
          {
            id: "payment",
            header: t("paymentStatus"),
            card: "action",
            sortable: true,
            sortValue: (sale) => sale.paymentStatus,
            cell: (sale) => <PaymentBadge status={sale.paymentStatus} />,
          },
        ]}
      />
    </div>
  );
}

function alertLines(product: Product, warehouseId: string) {
  return product.stocks.filter((stock) => stock.tracked && stock.stockAlert != null && (!warehouseId || stock.warehouseId === warehouseId));
}

function alertLevel(product: Product, warehouseId: string) {
  const lines = alertLines(product, warehouseId);
  if (lines.length) return Math.min(...lines.map((stock) => stock.stockAlert ?? 0));
  return product.stockAlert;
}

function isLowStock(product: Product, warehouseId: string) {
  const lines = alertLines(product, warehouseId);
  if (lines.length || product.stocks.some((stock) => stock.stockAlert != null)) {
    return lines.some((stock) => stock.qty <= (stock.stockAlert ?? 0));
  }
  if (product.stockAlert == null) return false;
  if (!warehouseId) return product.totalQty <= product.stockAlert;
  const stock = product.stocks.find((line) => line.warehouseId === warehouseId && line.tracked);
  return Boolean(stock && stock.qty <= product.stockAlert);
}

function quantityOf(product: Product, warehouseId: string) {
  if (!warehouseId) return product.totalQty;
  return product.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
}

function PaymentBadge({ status }: { status: PaymentStatus }) {
  const { t } = useAppearance();
  const styles = {
    paid: "bg-[color-mix(in_srgb,var(--green)_12%,white)] text-[var(--green)]",
    partial: "bg-[color-mix(in_srgb,var(--theme)_12%,white)] text-[var(--theme)]",
    pending: "bg-[color-mix(in_srgb,var(--red)_10%,white)] text-[var(--red)]",
  };
  const label = status === "paid" ? t("paid") : status === "partial" ? t("partial") : t("unpaid");
  return <span className={`inline-flex rounded-md px-2.5 py-1 text-xs font-medium ${styles[status]}`}>{label}</span>;
}

function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const scaled = value / power;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return nice * power;
}

function WeekChart({ series }: { series: DashboardPoint[] }) {
  const { t } = useAppearance();
  const [hover, setHover] = useState<number | null>(null);
  const [salesOn, setSalesOn] = useState(true);
  const [purchasesOn, setPurchasesOn] = useState(true);
  const peak = Math.max(0, ...series.map((day) => Math.max(salesOn ? day.sales : 0, purchasesOn ? day.purchases : 0)));
  const chartMax = niceMax(peak);
  const ticks = [5, 4, 3, 2, 1, 0].map((step) => (chartMax * step) / 5);
  if (series.length === 0) {
    return <p className="py-16 text-center text-sm text-zinc-400">{t("noSalesOrPurchasesInPeriod")}</p>;
  }
  const day = hover === null ? null : series[hover];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <SeriesToggle label={t("sales")} color="var(--theme)" pressed={salesOn} onClick={() => setSalesOn((value) => !value)} />
          <SeriesToggle label={t("purchases")} color="var(--blue)" pressed={purchasesOn} onClick={() => setPurchasesOn((value) => !value)} />
        </div>
        <p className="flex min-h-5 flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
          {day ? (
            <>
              <span className="font-medium text-zinc-700">{day.date}</span>
              {salesOn ? <span className="font-medium text-[var(--theme)]">{t("sales")} {money(day.sales)}</span> : null}
              {purchasesOn ? <span className="font-medium text-[var(--blue)]">{t("purchases")} {money(day.purchases)}</span> : null}
            </>
          ) : (
            t("selectDayToCompare")
          )}
        </p>
      </div>
      <div className="flex gap-3">
        <div className="flex h-52 flex-col justify-between pb-1 text-[11px] text-zinc-400">
          {ticks.map((tick) => (
            <span key={tick}>{Math.round(tick).toLocaleString("en-US")}</span>
          ))}
        </div>
        <div className="relative h-52 min-w-0 flex-1">
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
            {ticks.map((tick) => (
              <span key={tick} className="border-t border-dashed border-zinc-100" />
            ))}
          </div>
          <div className="absolute inset-0 flex items-end">
            {series.map((point, index) => (
              <div
                key={point.date}
                className={`flex h-full flex-1 items-end justify-center gap-1 rounded-lg ${hover === index ? "bg-[color-mix(in_srgb,var(--theme)_8%,transparent)]" : ""}`}
                onMouseEnter={() => setHover(index)}
                onMouseLeave={() => setHover(null)}
                onClick={() => setHover(index)}
              >
                {salesOn ? <Bar color="var(--theme)" height={(point.sales / chartMax) * 100} /> : null}
                {purchasesOn ? <Bar color="var(--blue)" height={(point.purchases / chartMax) * 100} /> : null}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex pl-12">
        {series.map((point, index) => (
          <span key={point.date} className={`flex-1 truncate text-center text-[10px] ${hover === index ? "font-medium text-zinc-600" : "text-zinc-400"}`}>
            {labelStep(series.length, index) ? point.date.slice(5) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function labelStep(length: number, index: number) {
  if (length <= 10) return true;
  const step = Math.ceil(length / 8);
  return index % step === 0 || index === length - 1;
}

function barHeight(height: number) {
  return height > 0 ? Math.max(height, 2) : 0;
}

function Bar({ color, height }: { color: string; height: number }) {
  return (
    <span
      className="block w-2.5 origin-bottom rounded-t-md shadow-[inset_0_0_0_1px_rgba(255,255,255,0.25)] transition-[height] duration-300 sm:w-3.5"
      style={{ height: `${barHeight(height)}%`, backgroundColor: color }}
    />
  );
}

function SeriesToggle({
  label,
  color,
  pressed,
  onClick,
}: {
  label: string;
  color: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition ${pressed ? "border-zinc-200 bg-zinc-50 text-zinc-700" : "border-transparent text-zinc-400"}`}
    >
      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: pressed ? color : "#d4d4d8" }} />
      {label}
    </button>
  );
}

function SharePie({ items }: { items: { id?: string; name: string; amount: number }[] }) {
  const { t } = useAppearance();
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const ranked = items.filter((item) => item.amount > 0).slice(0, 5);
  const total = ranked.reduce((sum, item) => sum + item.amount, 0);
  if (total <= 0) {
    return <p className="py-16 text-center text-sm text-zinc-400">{t("nothingToChartInPeriod")}</p>;
  }
  let cursor = 0;
  const slices = ranked.map((item, index) => {
    const start = cursor;
    cursor += item.amount / total;
    const end = index === ranked.length - 1 ? 1 : cursor;
    return { ...item, key: item.id ?? item.name, start, end, color: pieColors[index % pieColors.length] };
  });
  const active = slices.find((item) => item.key === (hover ?? pinned)) ?? null;
  const radius = 58;
  const ring = 2 * Math.PI * radius;
  return (
    <div className="flex flex-col items-center" onMouseLeave={() => setHover(null)}>
      <svg viewBox="0 0 200 200" className="h-52 w-52 font-sans" style={{ fontFamily: "inherit" }}>
        <circle cx="100" cy="100" r={radius} fill="none" stroke="var(--border)" strokeWidth="22" pointerEvents="none" />
        {slices.map((item) => {
          const length = Math.max((item.end - item.start) * ring - (slices.length > 1 ? 3 : 0), 1);
          const selected = active?.key === item.key;
          return (
            <circle
              key={item.key}
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke={item.color}
              strokeWidth={selected ? 30 : 22}
              strokeDasharray={`${length} ${ring - length}`}
              strokeDashoffset={-item.start * ring}
              transform="rotate(-90 100 100)"
              pointerEvents="stroke"
              className="cursor-pointer transition-[stroke-width] duration-200"
              onMouseEnter={() => setHover(item.key)}
              onClick={() => setPinned((current) => (current === item.key ? null : item.key))}
            />
          );
        })}
        <text x="100" y="96" textAnchor="middle" fill="var(--foreground)" fontSize="12" fontWeight="600">
          {money(active?.amount ?? total)}
        </text>
        <text x="100" y="114" textAnchor="middle" fill="var(--muted-foreground)" fontSize="11">
          {active ? shortName(active.name) : t("total")}
        </text>
      </svg>
      <div className="mt-1 flex w-full flex-col gap-1">
        {slices.map((item) => {
          const selected = active?.key === item.key;
          const percent = Math.round((item.amount / total) * 100);
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={pinned === item.key}
              onMouseEnter={() => setHover(item.key)}
              onClick={() => setPinned((current) => (current === item.key ? null : item.key))}
              className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${selected ? "bg-zinc-50 text-zinc-800" : "text-zinc-500 hover:bg-zinc-50"}`}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <span className="tabular-nums text-zinc-400">{percent}%</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function shortName(name: string) {
  return name.length > 16 ? `${name.slice(0, 15)}…` : name;
}

function PaymentChart({ series }: { series: DashboardPoint[] }) {
  const { t } = useAppearance();
  const [hover, setHover] = useState<number | null>(null);
  const [sentOn, setSentOn] = useState(true);
  const [receivedOn, setReceivedOn] = useState(true);
  if (series.length === 0) {
    return <p className="py-16 text-center text-sm text-zinc-400">{t("noPaymentsInPeriod")}</p>;
  }
  const width = 640;
  const height = 220;
  const peak = Math.max(0, ...series.map((day) => Math.max(sentOn ? day.sent : 0, receivedOn ? day.received : 0)));
  const max = niceMax(peak);
  const ticks = [0, 1, 2, 3, 4, 5, 6].map((step) => (max * step) / 6);
  const count = Math.max(series.length - 1, 1);
  const plotTop = 16;
  const plotBottom = height - 28;
  const plotHeight = plotBottom - plotTop;
  const xAt = (index: number) => 56 + (index * (width - 72)) / count;
  const yAt = (value: number) => plotTop + (1 - value / max) * plotHeight;
  const band = (width - 72) / count;
  const line = (key: "sent" | "received") => series.map((day, index) => `${xAt(index)},${yAt(day[key])}`).join(" ");
  const area = (key: "sent" | "received") => {
    const coords = series.map((day, index) => ({ x: xAt(index), y: yAt(day[key]) }));
    return `M ${coords[0].x} ${plotBottom} ${coords.map((point) => `L ${point.x} ${point.y}`).join(" ")} L ${coords[coords.length - 1].x} ${plotBottom} Z`;
  };
  const day = hover === null ? null : series[hover];
  return (
    <div onMouseLeave={() => setHover(null)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <SeriesToggle label={t("paymentSent")} color="var(--red)" pressed={sentOn} onClick={() => setSentOn((value) => !value)} />
          <SeriesToggle label={t("paymentReceived")} color="var(--blue)" pressed={receivedOn} onClick={() => setReceivedOn((value) => !value)} />
        </div>
        <p className="min-h-5 text-xs text-zinc-500">
          {day ? (
            <>
              <span className="font-medium text-zinc-700">{day.date}</span>
              {sentOn ? <span className="ml-3 font-medium text-[var(--red)]">{t("chartSent")} {money(day.sent)}</span> : null}
              {receivedOn ? <span className="ml-3 font-medium text-[var(--blue)]">{t("received")} {money(day.received)}</span> : null}
            </>
          ) : (
            t("hoverDayToCompare")
          )}
        </p>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full font-sans" style={{ fontFamily: "inherit" }}>
        {ticks.map((tick) => {
          const y = yAt(tick);
          return (
            <g key={tick}>
              <line x1="56" x2={width - 8} y1={y} y2={y} stroke="var(--border)" strokeDasharray="4 4" />
              <text x="0" y={y + 3} fill="var(--muted-foreground)" fontSize="10">
                {Math.round(tick).toLocaleString("en-US")}
              </text>
            </g>
          );
        })}
        {sentOn ? <path d={area("sent")} fill="var(--red)" opacity="0.12" pointerEvents="none" /> : null}
        {receivedOn ? <path d={area("received")} fill="var(--blue)" opacity="0.12" pointerEvents="none" /> : null}
        {sentOn ? (
          <polyline fill="none" stroke="var(--red)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={line("sent")} pointerEvents="none" />
        ) : null}
        {receivedOn ? (
          <polyline fill="none" stroke="var(--blue)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={line("received")} pointerEvents="none" />
        ) : null}
        {series.map((point, index) =>
          hover === index ? (
            <rect
              key={`${point.date}-glow`}
              x={xAt(index) - band / 2}
              y={plotTop}
              width={band}
              height={plotHeight}
              fill="color-mix(in srgb, var(--theme) 8%, transparent)"
              pointerEvents="none"
            />
          ) : null,
        )}
        {series.map((point, index) => {
          const x = xAt(index);
          const active = hover === index;
          return (
            <g key={`${point.date}-points`} pointerEvents="none">
              {sentOn ? <circle cx={x} cy={yAt(point.sent)} r={active ? 5 : 3.5} fill="white" stroke="var(--red)" strokeWidth="2.5" /> : null}
              {receivedOn ? <circle cx={x} cy={yAt(point.received)} r={active ? 5 : 3.5} fill="white" stroke="var(--blue)" strokeWidth="2.5" /> : null}
            </g>
          );
        })}
        {series.map((point, index) => (
          <rect
            key={`${point.date}-hit`}
            x={xAt(index) - band / 2}
            y={plotTop}
            width={band}
            height={plotHeight}
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => setHover(index)}
          />
        ))}
        {series.map((point, index) => {
          if (!labelStep(series.length, index)) return null;
          return (
            <text key={point.date} x={xAt(index)} y={height - 6} textAnchor="middle" fill={hover === index ? "#52525b" : "var(--muted-foreground)"} fontSize="10" fontWeight={hover === index ? 600 : 400}>
              {point.date.slice(5)}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
