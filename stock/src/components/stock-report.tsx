"use client";

import Link from "next/link";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table";
import { ReportExports, ReportFilterBar } from "@/components/report-filters";
import {
  Product,
  Quotation,
  StockAdjustment,
  StockMovement,
  StockReturn,
  StockTransfer,
  Trade,
  money,
} from "@/lib/api";
import { useAppearance } from "@/lib/appearance";
import {
  errorText,
  useAdjustments,
  useProduct,
  usePurchases,
  useQuotations,
  useReturns,
  useSales,
  useStockMovements,
  useStockSummary,
  useTransfers,
} from "@/lib/queries";
import { dayOf, documentDay, useReportFilters } from "@/lib/report-range";
import { usePageStore } from "@/lib/use-page-store";

const features = [
  { id: "movements", labelKey: "stockMovements" },
  { id: "sales", labelKey: "sales" },
  { id: "quotations", labelKey: "quotations" },
  { id: "purchases", labelKey: "purchases" },
  { id: "sale-returns", labelKey: "salesReturn" },
  { id: "purchase-returns", labelKey: "purchasesReturn" },
  { id: "transfers", labelKey: "transfer" },
  { id: "adjustments", labelKey: "adjustment" },
] as const;

type FeatureId = (typeof features)[number]["id"];

type HistoryRow = {
  id: string;
  date: string;
  reference: string;
  href: string;
  product: string;
  party: string;
  place: string;
  quantity: string;
  amount: string;
};

export function StockReport({
  products,
  loading,
}: {
  products: Product[];
  loading: boolean;
}) {
  const { t } = useAppearance();
  const filters = useReportFilters();
  const { warehouseId } = filters;
  const summaryQuery = useStockSummary(filters.ready, { from: filters.from, to: filters.to, warehouseId });
  const summary = summaryQuery.data;
  const rows = useMemo(() => {
    const moved = new Map((summary?.items ?? []).map((item) => [item.productId, item]));
    return products
      .filter((product) => !warehouseId || product.stocks.some((stock) => stock.warehouseId === warehouseId))
      .map((product) => ({
        id: product.id,
        code: product.code,
        name: product.name,
        category: product.category ?? "",
        price: product.price,
        stock: currentStock(product, warehouseId),
        unit: product.unit,
        opening: moved.get(product.id)?.opening ?? 0,
        received: moved.get(product.id)?.received ?? 0,
        issued: moved.get(product.id)?.issued ?? 0,
        closing: moved.get(product.id)?.closing ?? 0,
      }));
  }, [products, summary, warehouseId]);
  const headers = [t("code"), t("name"), t("category"), t("price"), t("openingStock"), t("receivedStock"), t("issuedStock"), t("closingStock"), t("currentStock")];

  function exportRows(items: typeof rows) {
    return items.map((row) => [row.code, row.name, row.category, row.price.toFixed(2), qtyText(row.opening), qtyText(row.received), qtyText(row.issued), qtyText(row.closing), stockText(row.stock, row.unit)]);
  }

  return (
    <div className="space-y-3">
      {summaryQuery.error ? <p className="text-sm text-rose-500">{errorText(summaryQuery.error, t("couldNotLoadReports"))}</p> : null}
      <ReportFilterBar />
      {summary?.recordedSince && filters.from < dayOf(summary.recordedSince) ? (
        <p className="text-xs text-muted-foreground">{t("movementsSince").replace("{date}", dayOf(summary.recordedSince))}</p>
      ) : null}
      <DataTable
        title={t("stockReportTitle")}
        rows={loading || summaryQuery.isPending ? [] : rows}
        minWidth={1040}
        getRowId={(row) => row.id}
        searchText={(row) => [row.code, row.name, row.category, row.price.toFixed(2), stockText(row.stock, row.unit)].join(" ")}
        empty={loading || summaryQuery.isPending ? t("loading") : t("noProductsFound")}
        columns={[
          { id: "code", header: t("code"), sortable: true, sortValue: (row) => row.code, cell: (row) => row.code },
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
          { id: "category", header: t("category"), sortable: true, sortValue: (row) => row.category, cell: (row) => row.category },
          {
            id: "price",
            header: t("price"),
            sortable: true,
            sortValue: (row) => row.price,
            cell: (row) => row.price.toFixed(2),
          },
          ...(["opening", "received", "issued", "closing"] as const).map((id) => ({
            id,
            header: t(`${id}Stock`),
            sortable: true,
            sortValue: (row: (typeof rows)[number]) => row[id],
            cell: (row: (typeof rows)[number]) => <span className="tabular-nums">{qtyText(row[id])}</span>,
          })),
          {
            id: "stock",
            header: t("currentStock"),
            sortable: true,
            sortValue: (row) => row.stock,
            cell: (row) => stockText(row.stock, row.unit),
          },
          {
            id: "action",
            header: t("action"),
            cell: (row) => (
              <Link href={`/reports/stock/${row.id}`} className="inline-flex rounded-md bg-[var(--theme)] px-3 py-1.5 text-xs font-medium text-white">
                {t("reports")}
              </Link>
            ),
          },
        ]}
        toolbar={(visible) => (
          <ReportExports title={t("stockReportTitle")} headers={headers} rows={() => exportRows(visible)} />
        )}
      />
    </div>
  );
}

export function StockProductReport({ productId }: { productId: string }) {
  const { t } = useAppearance();
  const [{ feature }, set] = usePageStore(() => ({
    feature: "movements" as FeatureId,
  }));
  const { from, to, warehouseId, ready } = useReportFilters();
  const range = { from, to, warehouseId };
  const productQuery = useProduct(productId);
  const product = productQuery.data ?? null;
  // Only the open tab is read. Going back to a tab shows it from the cache.
  const on = (id: FeatureId) => ready && feature === id;
  const movementsQuery = useStockMovements(on("movements"), { ...range, productId });
  const salesQuery = useSales(on("sales"), range);
  const purchasesQuery = usePurchases(on("purchases"), range);
  const quotationsQuery = useQuotations(range, on("quotations"));
  const saleReturnsQuery = useReturns("sale", on("sale-returns"), range);
  const purchaseReturnsQuery = useReturns("purchase", on("purchase-returns"), range);
  const transfersQuery = useTransfers(on("transfers"), range);
  const adjustmentsQuery = useAdjustments(range, on("adjustments"));
  const open = {
    movements: movementsQuery,
    sales: salesQuery,
    purchases: purchasesQuery,
    quotations: quotationsQuery,
    "sale-returns": saleReturnsQuery,
    "purchase-returns": purchaseReturnsQuery,
    transfers: transfersQuery,
    adjustments: adjustmentsQuery,
  }[feature];
  const loading = productQuery.isPending || open.isPending;
  const error = errorText(productQuery.error ?? open.error, t("couldNotLoadThisProduct"));

  const rows = useMemo(() => {
    if (!product) return [];
    const unit = product.unit;
    if (feature === "movements") return movementHistory(movementsQuery.data ?? [], unit, t);
    if (feature === "sales") return tradeHistory(salesQuery.data ?? [], product, unit, "sale");
    if (feature === "purchases") return tradeHistory(purchasesQuery.data ?? [], product, unit, "purchase");
    if (feature === "quotations") return quotationHistory(quotationsQuery.data ?? [], product, unit);
    if (feature === "sale-returns") return returnHistory(saleReturnsQuery.data ?? [], product, unit, "sale");
    if (feature === "purchase-returns") return returnHistory(purchaseReturnsQuery.data ?? [], product, unit, "purchase");
    if (feature === "transfers") return transferHistory(transfersQuery.data ?? [], product, unit);
    return adjustmentHistory(adjustmentsQuery.data ?? [], product, unit, t);
  }, [
    adjustmentsQuery.data,
    feature,
    movementsQuery.data,
    product,
    purchaseReturnsQuery.data,
    purchasesQuery.data,
    quotationsQuery.data,
    saleReturnsQuery.data,
    salesQuery.data,
    t,
    transfersQuery.data,
  ]);

  const partyHeader =
    feature === "movements" ? t("movementKind") :
    feature === "purchases" || feature === "purchase-returns"
      ? t("supplier")
      : feature === "transfers"
        ? t("fromWarehouse")
        : feature === "adjustments"
          ? t("warehouse")
          : t("customer");
  const placeHeader = feature === "transfers" ? t("to") : feature === "adjustments" ? t("action") : t("warehouse");
  const amountHeader = feature === "movements" ? t("movementBalance") : feature === "adjustments" ? t("difference") : t("subtotal");
  const quantityHeader = feature === "movements" ? t("movementChange") : t("quantity");
  const headers = [t("date"), t("reference"), t("productName"), partyHeader, placeHeader, quantityHeader, amountHeader];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-[#222]">{t("stockReportTitle")}</h1>
        <p className="text-sm text-zinc-400">
          <Link href="/reports/stock" className="hover:text-[var(--theme)]">
            {t("reports")}
          </Link>
          <span className="px-1">|</span>
          {t("stockReportTitle")}
        </p>
      </div>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <ReportFilterBar />
      <h2 className="text-center text-lg text-[#222]">{product?.name ?? (loading ? t("loading") : t("product"))}</h2>
      <div className="max-w-md overflow-hidden rounded-md border border-[#ececec] bg-white">
        <table className="w-full text-sm">
          <thead className="bg-[#f7f7f8] text-left text-zinc-500">
            <tr>
              <th className="px-3 py-2 font-medium">{t("warehouse")}</th>
              <th className="px-3 py-2 font-medium">{t("quantity")}</th>
            </tr>
          </thead>
          <tbody>
            {(product?.stocks.length ? product.stocks : []).map((stock) => (
              <tr key={stock.warehouseId} className="border-t border-[#f1f1f1]">
                <td className="px-3 py-2">{stock.warehouseName}</td>
                <td className="px-3 py-2">{stock.qty.toFixed(2)} {product?.unit}</td>
              </tr>
            ))}
            {product && product.stocks.length === 0 ? (
              <tr className="border-t border-[#f1f1f1]">
                <td className="px-3 py-2">{product.warehouseName}</td>
                <td className="px-3 py-2">{product.totalQty.toFixed(2)} {product.unit}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <section className="overflow-hidden rounded-lg border border-[#ececec] bg-white">
        <div className="flex gap-1 overflow-x-auto border-b border-[#eee] px-3">
          {features.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => set({ feature: item.id })}
              className={`border-b-2 px-3 py-3 text-sm whitespace-nowrap ${
                feature === item.id ? "border-[var(--theme)] font-medium text-[var(--theme)]" : "border-transparent text-zinc-500"
              }`}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
        <DataTable
          key={feature}
          rows={loading ? [] : rows}
          minWidth={900}
          getRowId={(row) => row.id}
          searchText={(row) => [row.date, row.reference, row.product, row.party, row.place, row.quantity, row.amount].join(" ")}
          empty={loading ? t("loading") : feature === "movements" ? t("noStockMovements") : t("noHistoryForProduct")}
          columns={[
            { id: "date", header: t("date"), sortable: true, sortValue: (row) => row.date, cell: (row) => row.date },
            {
              id: "reference",
              header: t("reference"),
              sortable: true,
              sortValue: (row) => row.reference,
              cell: (row) =>
                row.href ? (
                  <Link href={row.href} className="font-medium text-[var(--theme)]">
                    {row.reference}
                  </Link>
                ) : (
                  row.reference
                ),
            },
            { id: "product", header: t("productName"), sortable: true, sortValue: (row) => row.product, cell: (row) => row.product },
            { id: "party", header: partyHeader, sortable: true, sortValue: (row) => row.party, cell: (row) => row.party },
            { id: "place", header: placeHeader, sortable: true, sortValue: (row) => row.place, cell: (row) => row.place },
            { id: "quantity", header: quantityHeader, sortable: true, sortValue: (row) => row.quantity, cell: (row) => row.quantity },
            { id: "amount", header: amountHeader, sortable: true, sortValue: (row) => row.amount, cell: (row) => row.amount },
          ]}
          toolbar={(visible) => (
            <ReportExports
              title={`${product?.name ?? t("productReportShort")} - ${t(features.find((item) => item.id === feature)?.labelKey ?? "sales")}`}
              headers={headers}
              rows={() => visible.map((row) => [row.date, row.reference, row.product, row.party, row.place, row.quantity, row.amount])}
            />
          )}
        />
      </section>
    </div>
  );
}

function currentStock(product: Product, warehouseId: string) {
  if (!warehouseId) return product.totalQty;
  return product.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
}

function stockText(qty: number, unit: string) {
  const amount = Number.isInteger(qty) ? String(qty) : qty.toFixed(2);
  return unit ? `${amount} ${unit}` : amount;
}

function lineQty(qty: number, unit: string) {
  const amount = Number.isInteger(qty) ? String(qty) : qty.toFixed(2);
  return unit ? `${amount} ${unit}` : amount;
}

/** Three decimals are kept, because weights and lengths are sold in parts. */
function qtyText(qty: number) {
  return String(Math.round(qty * 1000) / 1000);
}

const movementLabels: Record<string, string> = {
  start: "movementStart",
  opening: "movementOpening",
  sale: "movementSale",
  purchase: "movementPurchase",
  "sale-return": "movementSaleReturn",
  "purchase-return": "movementPurchaseReturn",
  transfer: "movementTransfer",
  adjustment: "movementAdjustment",
  production: "movementProduction",
  "product-removed": "movementRemoved",
};

const movementPages: Record<string, string> = {
  sale: "/sales",
  purchase: "/purchases",
  "sale-return": "/sales-return",
  "purchase-return": "/purchases-return",
  adjustment: "/adjustment",
};

function movementHistory(rows: StockMovement[], unit: string, t: (key: string) => string): HistoryRow[] {
  return rows.map((row) => ({
    id: row.id,
    date: dayOf(row.createdAt),
    reference: row.reference ?? "—",
    href: row.sourceId && !row.undo && movementPages[row.kind] ? `${movementPages[row.kind]}/${row.sourceId}` : "",
    product: row.productName,
    party: `${t(movementLabels[row.kind] ?? "movementOther")}${row.undo ? ` (${t("movementUndone")})` : ""}`,
    place: row.warehouseName,
    quantity: `${row.change > 0 ? "+" : ""}${lineQty(row.change, unit)}`,
    amount: lineQty(row.balance, unit),
  }));
}

function tradeHistory(rows: Trade[], product: Product, unit: string, kind: "sale" | "purchase"): HistoryRow[] {
  return rows.flatMap((row) =>
    row.lines
      .filter((line) => line.productId === product.id)
      .map((line) => ({
        id: `${row.id}-${line.key}`,
        date: documentDay(row),
        reference: row.reference,
        href: kind === "sale" ? `/sales/${row.id}` : `/purchases/${row.id}`,
        product: line.productName,
        party: row.partyName,
        place: row.warehouseName,
        quantity: lineQty(line.qty, unit),
        amount: money(line.lineTotal),
      })),
  );
}

function quotationHistory(rows: Quotation[], product: Product, unit: string): HistoryRow[] {
  return rows.flatMap((row) =>
    row.lines
      .filter((line) => line.productId === product.id)
      .map((line) => ({
        id: `${row.id}-${line.key}`,
        date: dayOf(row.createdAt),
        reference: row.reference,
        href: `/quotations/${row.id}`,
        product: line.productName,
        party: row.partyName,
        place: row.warehouseName,
        quantity: lineQty(line.qty, unit),
        amount: money(line.lineTotal),
      })),
  );
}

function returnHistory(rows: StockReturn[], product: Product, unit: string, kind: "sale" | "purchase"): HistoryRow[] {
  return rows.flatMap((row) =>
    row.lines
      .filter((line) => line.productId === product.id)
      .map((line) => ({
        id: `${row.id}-${line.key}`,
        date: dayOf(row.createdAt),
        reference: row.reference,
        href: kind === "sale" ? `/sales-return/${row.id}` : `/purchases-return/${row.id}`,
        product: line.productName,
        party: row.partyName,
        place: row.warehouseName,
        quantity: lineQty(line.qty, unit),
        amount: money(line.lineTotal),
      })),
  );
}

function transferHistory(rows: StockTransfer[], product: Product, unit: string): HistoryRow[] {
  return rows.flatMap((row) =>
    row.lines
      .filter((line) => line.productId === product.id)
      .map((line, index) => ({
        id: `${row.id}-${index}`,
        date: dayOf(row.createdAt),
        reference: row.reference,
        href: "/transfer",
        product: line.productName,
        party: row.fromWarehouseName,
        place: row.toWarehouseName,
        quantity: lineQty(line.qty, unit),
        amount: "",
      })),
  );
}

function adjustmentHistory(rows: StockAdjustment[], product: Product, unit: string, t: (key: string) => string): HistoryRow[] {
  return rows.flatMap((row) =>
    row.lines
      .filter((line) => line.productId === product.id)
      .map((line, index) => ({
        id: `${row.id}-${index}`,
        date: dayOf(row.createdAt),
        reference: row.reference,
        href: `/adjustment/${row.id}`,
        product: line.productName,
        party: row.warehouseName,
        place: line.action === "add" ? t("adjustmentAdd") : line.action === "reduce" ? t("adjustmentReduce") : t("adjustmentSame"),
        quantity: lineQty(line.actualQty, unit),
        amount: lineQty(line.difference, unit),
      })),
  );
}
