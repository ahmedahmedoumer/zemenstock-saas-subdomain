"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DataTable, FileIcon, ToolbarButton } from "@/components/data-table";
import { FilterSelect } from "@/components/filter-select";
import {
  Product,
  Quotation,
  StockAdjustment,
  StockReturn,
  StockTransfer,
  Trade,
  Warehouse,
  getAdjustments,
  getProduct,
  getPurchases,
  getQuotations,
  getReturns,
  getSales,
  getTransfers,
  money,
} from "@/lib/api";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";

const features = [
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
  warehouses,
  loading,
}: {
  products: Product[];
  warehouses: Warehouse[];
  loading: boolean;
}) {
  const { t } = useAppearance();
  const [warehouseId, setWarehouseId] = useState("");
  const rows = useMemo(
    () =>
      products.map((product) => ({
        id: product.id,
        code: product.code,
        name: product.name,
        category: product.category ?? "",
        price: product.price,
        stock: currentStock(product, warehouseId),
        unit: product.unit,
      })),
    [products, warehouseId],
  );
  const headers = [t("code"), t("name"), t("category"), t("price"), t("currentStock")];

  function exportRows(items: typeof rows) {
    return items.map((row) => [row.code, row.name, row.category, row.price.toFixed(2), stockText(row.stock, row.unit)]);
  }

  return (
    <div className="space-y-3">
      <FilterSelect
        label={t("warehouse")}
        value={warehouseId}
        onValueChange={setWarehouseId}
        emptyLabel={t("chooseWarehouse")}
        placeholder={t("chooseWarehouse")}
        className="w-full sm:ml-auto sm:max-w-xs"
        options={warehouses.map((warehouse) => ({ value: warehouse.id, label: warehouse.name }))}
      />
      <DataTable
        rows={loading ? [] : rows}
        minWidth={860}
        getRowId={(row) => row.id}
        searchText={(row) => [row.code, row.name, row.category, row.price.toFixed(2), stockText(row.stock, row.unit)].join(" ")}
        empty={loading ? t("loading") : t("noProductsFound")}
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
          <>
            <ToolbarButton tone="green" onClick={() => printTable(t("stockReportTitle"), headers, exportRows(visible))}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel("stock-report.xls", headers, exportRows(visible))}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
    </div>
  );
}

export function StockProductReport({ productId }: { productId: string }) {
  const { t } = useAppearance();
  const [product, setProduct] = useState<Product | null>(null);
  const [sales, setSales] = useState<Trade[]>([]);
  const [purchases, setPurchases] = useState<Trade[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [saleReturns, setSaleReturns] = useState<StockReturn[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<StockReturn[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [feature, setFeature] = useState<FeatureId>("sales");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      getProduct(productId),
      getSales(),
      getPurchases(),
      getQuotations(),
      getReturns("sale"),
      getReturns("purchase"),
      getTransfers(),
      getAdjustments(),
    ])
      .then(([item, saleRows, purchaseRows, quotationRows, saleReturnRows, purchaseReturnRows, transferRows, adjustmentRows]) => {
        setProduct(item);
        setSales(saleRows);
        setPurchases(purchaseRows);
        setQuotations(quotationRows);
        setSaleReturns(saleReturnRows);
        setPurchaseReturns(purchaseReturnRows);
        setTransfers(transferRows);
        setAdjustments(adjustmentRows);
        setError(null);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : t("couldNotLoadThisProduct")))
      .finally(() => setLoading(false));
  }, [productId]);

  const rows = useMemo(() => {
    if (!product) return [];
    const unit = product.unit;
    if (feature === "sales") return tradeHistory(sales, product, unit, "sale");
    if (feature === "purchases") return tradeHistory(purchases, product, unit, "purchase");
    if (feature === "quotations") return quotationHistory(quotations, product, unit);
    if (feature === "sale-returns") return returnHistory(saleReturns, product, unit, "sale");
    if (feature === "purchase-returns") return returnHistory(purchaseReturns, product, unit, "purchase");
    if (feature === "transfers") return transferHistory(transfers, product, unit);
    return adjustmentHistory(adjustments, product, unit, t);
  }, [adjustments, feature, product, purchaseReturns, purchases, quotations, saleReturns, sales, t, transfers]);

  const partyHeader =
    feature === "purchases" || feature === "purchase-returns"
      ? t("supplier")
      : feature === "transfers"
        ? t("fromWarehouse")
        : feature === "adjustments"
          ? t("warehouse")
          : t("customer");
  const placeHeader = feature === "transfers" ? t("to") : feature === "adjustments" ? t("action") : t("warehouse");
  const amountHeader = feature === "adjustments" ? t("difference") : t("subtotal");
  const headers = [t("date"), t("reference"), t("productName"), partyHeader, placeHeader, t("quantity"), amountHeader];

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
              onClick={() => setFeature(item.id)}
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
          empty={loading ? t("loading") : t("noHistoryForProduct")}
          columns={[
            { id: "date", header: t("date"), sortable: true, sortValue: (row) => row.date, cell: (row) => row.date },
            {
              id: "reference",
              header: t("reference"),
              sortable: true,
              sortValue: (row) => row.reference,
              cell: (row) => (
                <Link href={row.href} className="font-medium text-[var(--theme)]">
                  {row.reference}
                </Link>
              ),
            },
            { id: "product", header: t("productName"), sortable: true, sortValue: (row) => row.product, cell: (row) => row.product },
            { id: "party", header: partyHeader, sortable: true, sortValue: (row) => row.party, cell: (row) => row.party },
            { id: "place", header: placeHeader, sortable: true, sortValue: (row) => row.place, cell: (row) => row.place },
            { id: "quantity", header: t("quantity"), sortable: true, sortValue: (row) => row.quantity, cell: (row) => row.quantity },
            { id: "amount", header: amountHeader, sortable: true, sortValue: (row) => row.amount, cell: (row) => row.amount },
          ]}
          toolbar={(visible) => (
            <>
              <ToolbarButton
                tone="green"
                onClick={() =>
                  printTable(
                    product?.name ?? t("productReportShort"),
                    headers,
                    visible.map((row) => [row.date, row.reference, row.product, row.party, row.place, row.quantity, row.amount]),
                  )
                }
              >
                <FileIcon /> {t("pdf")}
              </ToolbarButton>
              <ToolbarButton
                tone="red"
                onClick={() =>
                  downloadExcel(
                    "product-report.xls",
                    headers,
                    visible.map((row) => [row.date, row.reference, row.product, row.party, row.place, row.quantity, row.amount]),
                  )
                }
              >
                <FileIcon /> {t("excel")}
              </ToolbarButton>
            </>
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

function tradeHistory(rows: Trade[], product: Product, unit: string, kind: "sale" | "purchase"): HistoryRow[] {
  return rows.flatMap((row) =>
    row.lines
      .filter((line) => line.productId === product.id)
      .map((line) => ({
        id: `${row.id}-${line.key}`,
        date: row.createdAt.slice(0, 10),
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
        date: row.createdAt.slice(0, 10),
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
        date: row.createdAt.slice(0, 10),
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
        date: row.createdAt.slice(0, 10),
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
        date: row.createdAt.slice(0, 10),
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
