"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pie, PieChart, Sector, type PieSectorShapeProps } from "recharts";
import { DataTable, FileIcon, ToolbarButton } from "@/components/data-table";
import { FilterSelect } from "@/components/filter-select";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { PurchasesIcon, PurchasesReturnIcon, SalesIcon, SalesReturnIcon } from "@/components/icons";
import {
  Expense,
  Quotation,
  StockReturn,
  Trade,
  Warehouse,
  getExpenses,
  getProducts,
  getPurchases,
  getQuotations,
  getReturns,
  getSales,
  getWarehouses,
  money,
  type Product,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { printTable } from "@/lib/export";

const tabs = [
  { id: "quotations", labelKey: "quotations" },
  { id: "sales", labelKey: "sales" },
  { id: "sale-returns", labelKey: "salesReturn" },
  { id: "purchase-returns", labelKey: "purchasesReturn" },
  { id: "expenses", labelKey: "expenses" },
] as const;

type TabId = (typeof tabs)[number]["id"];

type ActivityRow = {
  id: string;
  date: string;
  reference: string;
  href: string;
  party: string;
  warehouse: string;
  total: number;
  status: string;
};

const pieColors = ["#7c5cfc", "#c4b5fd", "#5b2cdb", "#ddd6fe", "#a78bfa"];

export function WarehouseReport() {
  const { t } = useAppearance();
  const access = useAccess();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Trade[]>([]);
  const [purchases, setPurchases] = useState<Trade[]>([]);
  const [saleReturns, setSaleReturns] = useState<StockReturn[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<StockReturn[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [tab, setTab] = useState<TabId>("quotations");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getWarehouses(),
      getProducts(),
      getSales(),
      getPurchases(),
      getReturns("sale"),
      getReturns("purchase"),
      getQuotations(),
      getExpenses(),
    ])
      .then(([warehouseRows, productRows, saleRows, purchaseRows, saleReturnRows, purchaseReturnRows, quotationRows, expenseRows]) => {
        setWarehouses(warehouseRows);
        setProducts(productRows);
        setSales(saleRows);
        setPurchases(purchaseRows);
        setSaleReturns(saleReturnRows);
        setPurchaseReturns(purchaseReturnRows);
        setQuotations(quotationRows);
        setExpenses(expenseRows);
        setError(null);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : t("couldNotLoadWarehouseReport")))
      .finally(() => setLoading(false));
  }, []);

  const matches = (id: string) => !warehouseId || id === warehouseId;
  const allowedWarehouses = warehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id));
  const scopedSales = sales.filter((row) => matches(row.warehouseId) && access.canSeeRecord({ module: "sales", warehouseId: row.warehouseId, createdById: row.createdById }));
  const scopedPurchases = purchases.filter(
    (row) => matches(row.warehouseId) && access.canSeeRecord({ module: "purchases", warehouseId: row.warehouseId, createdById: row.createdById }),
  );
  const scopedSaleReturns = saleReturns.filter(
    (row) => matches(row.warehouseId) && access.canSeeRecord({ module: "sales-return", warehouseId: row.warehouseId, createdById: row.createdById }),
  );
  const scopedPurchaseReturns = purchaseReturns.filter(
    (row) => matches(row.warehouseId) && access.canSeeRecord({ module: "purchase-return", warehouseId: row.warehouseId, createdById: row.createdById }),
  );

  const rows = useMemo(() => {
    if (tab === "quotations") {
      return quotations
        .filter((row) => matches(row.warehouseId) && access.canSeeRecord({ module: "quotations", warehouseId: row.warehouseId, createdById: row.createdById }))
        .map(quotationRow);
    }
    if (tab === "sales") return scopedSales.map((row) => tradeRow(row, "sale", t));
    if (tab === "sale-returns") return scopedSaleReturns.map((row) => returnRow(row, "sale", t));
    if (tab === "purchase-returns") return scopedPurchaseReturns.map((row) => returnRow(row, "purchase", t));
    return expenses
      .filter((row) => matches(row.warehouseId) && access.canSeeRecord({ module: "expenses", warehouseId: row.warehouseId, createdById: row.createdById }))
      .map((row) => ({
        id: row.id,
        date: (row.date ?? row.createdAt).slice(0, 10),
        reference: row.reference,
        href: "/expenses",
        party: row.categoryName,
        warehouse: row.warehouseName,
        total: row.amount,
        status: row.paymentMethod === "bank" ? row.bankName ?? t("bank") : t("cash"),
      }));
  }, [access, expenses, quotations, scopedPurchaseReturns, scopedSaleReturns, scopedSales, t, tab, warehouseId]);

  const partyHeader = tab === "purchase-returns" ? t("supplier") : tab === "expenses" ? t("category") : t("customer");
  const totalHeader = tab === "expenses" ? t("amount") : t("grandTotal");
  const headers = [t("date"), t("reference"), partyHeader, t("warehouse"), totalHeader, t("status")];
  const shares = useMemo(() => warehouseShares(allowedWarehouses, products), [allowedWarehouses, products]);

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <FilterSelect
        label={t("warehouse")}
        value={warehouseId}
        onValueChange={setWarehouseId}
        emptyLabel={t("allWarehousesTitle")}
        placeholder={t("allWarehousesTitle")}
        className="mx-auto w-full max-w-xl"
        options={allowedWarehouses.map((warehouse) => ({ value: warehouse.id, label: warehouse.name }))}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <CountCard icon={<SalesIcon />} label={t("sales")} value={scopedSales.length} />
        <CountCard icon={<PurchasesIcon />} label={t("purchases")} value={scopedPurchases.length} />
        <CountCard icon={<PurchasesReturnIcon />} label={t("purchasesReturn")} value={scopedPurchaseReturns.length} />
        <CountCard icon={<SalesReturnIcon />} label={t("salesReturn")} value={scopedSaleReturns.length} />
      </div>
      <section className="overflow-hidden rounded-lg border border-[#ececec] bg-white">
        <div className="flex gap-1 overflow-x-auto border-b border-[#eee] px-3">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`border-b-2 px-3 py-3 text-sm whitespace-nowrap ${
                tab === item.id ? "border-[var(--theme)] font-medium text-[var(--theme)]" : "border-transparent text-zinc-500"
              }`}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
        <DataTable
          key={tab}
          rows={loading ? [] : rows}
          minWidth={760}
          getRowId={(row) => row.id}
          searchText={(row) => [row.date, row.reference, row.party, row.warehouse, row.status, row.total.toFixed(2)].join(" ")}
          empty={loading ? t("loading") : t("nothingInWarehouse")}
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
            { id: "party", header: partyHeader, sortable: true, sortValue: (row) => row.party, cell: (row) => row.party },
            { id: "warehouse", header: t("warehouse"), sortable: true, sortValue: (row) => row.warehouse, cell: (row) => row.warehouse },
            {
              id: "total",
              header: totalHeader,
              sortable: true,
              sortValue: (row) => row.total,
              cell: (row) => row.total.toFixed(2),
            },
            {
              id: "status",
              header: t("status"),
              sortable: true,
              sortValue: (row) => row.status,
              cell: (row) => <span className="inline-flex rounded-md border border-[#d9ccff] px-2 py-0.5 text-xs text-[var(--theme)]">{row.status}</span>,
            },
          ]}
          toolbar={(visible) => (
            <ToolbarButton
              tone="green"
              onClick={() =>
                printTable(
                  t("warehouseReport"),
                  headers,
                  visible.map((row) => [row.date, row.reference, row.party, row.warehouse, row.total.toFixed(2), row.status]),
                )
              }
            >
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
          )}
        />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <WarehousePie
          title={t("totalItemsAndQuantity")}
          shares={shares}
          size="quantity"
          lines={[
            { label: t("items"), value: (share) => share.items.toLocaleString("en-US") },
            { label: t("quantity"), value: (share) => amountText(share.quantity) },
          ]}
        />
        <WarehousePie
          title={t("valueByCostAndPrice")}
          shares={shares}
          size="value"
          lines={[
            { label: t("cost"), value: (share) => money(share.cost) },
            { label: t("price"), value: (share) => money(share.price) },
          ]}
        />
      </div>
    </div>
  );
}

function tradeRow(row: Trade, kind: "sale" | "purchase", t: (key: string) => string): ActivityRow {
  return {
    id: row.id,
    date: row.createdAt.slice(0, 10),
    reference: row.reference,
    href: kind === "sale" ? `/sales/${row.id}` : `/purchases/${row.id}`,
    party: row.partyName,
    warehouse: row.warehouseName,
    total: row.grandTotal,
    status: statusLabel(row.paymentStatus, t),
  };
}

function returnRow(row: StockReturn, kind: "sale" | "purchase", t: (key: string) => string): ActivityRow {
  return {
    id: row.id,
    date: row.createdAt.slice(0, 10),
    reference: row.reference,
    href: kind === "sale" ? `/sales-return/${row.id}` : `/purchases-return/${row.id}`,
    party: row.partyName,
    warehouse: row.warehouseName,
    total: row.grandTotal,
    status: statusLabel(row.paymentStatus, t),
  };
}

function quotationRow(row: Quotation): ActivityRow {
  return {
    id: row.id,
    date: row.createdAt.slice(0, 10),
    reference: row.reference,
    href: `/quotations/${row.id}`,
    party: row.partyName,
    warehouse: row.warehouseName,
    total: row.grandTotal,
    status: row.status.charAt(0).toUpperCase() + row.status.slice(1),
  };
}

function statusLabel(status: string, t: (key: string) => string) {
  if (status === "paid") return t("paid");
  if (status === "partial") return t("partial");
  return t("pending");
}

type Share = {
  id: string;
  name: string;
  items: number;
  quantity: number;
  cost: number;
  price: number;
  fill: string;
};

function warehouseShares(warehouses: Warehouse[], products: Product[]): Share[] {
  return warehouses.map((warehouse, index) => {
    let items = 0;
    let quantity = 0;
    let cost = 0;
    let price = 0;
    for (const product of products) {
      for (const stock of product.stocks) {
        if (stock.warehouseId !== warehouse.id || stock.qty <= 0) continue;
        items += 1;
        quantity += stock.qty;
        cost += stock.qty * product.cost;
        price += stock.qty * product.price;
      }
    }
    return { id: warehouse.id, name: warehouse.name, items, quantity, cost, price, fill: pieColors[index % pieColors.length] };
  });
}

function CountCard({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <article className="flex items-center justify-center gap-4 rounded-md border border-[#ececec] bg-white px-4 py-5 text-[var(--theme)]">
      <span className="text-[#c4b5fd]">{icon}</span>
      <div className="text-center">
        <p className="text-sm">{label}</p>
        <p className="text-lg font-semibold">{value}</p>
      </div>
    </article>
  );
}

const chartConfig = {
  items: { label: "Items" },
  quantity: { label: "Quantity" },
  cost: { label: "Cost" },
  price: { label: "Price" },
} satisfies ChartConfig;

function EmptyChartMessage() {
  const { t } = useAppearance();
  return <p className="py-10 text-center text-sm text-zinc-400">{t("noStockToChart")}</p>;
}

function WarehousePie({
  title,
  shares,
  size,
  lines,
}: {
  title: string;
  shares: Share[];
  size: "quantity" | "value";
  lines: { label: string; value: (share: Share) => string }[];
}) {
  const data = shares
    .filter((share) => share.quantity > 0)
    .map((share) => ({
      ...share,
      slice: size === "quantity" ? share.quantity : Math.max(share.price, share.cost),
    }))
    .filter((share) => share.slice > 0);
  return (
    <section className="rounded-lg border border-[#ececec] bg-white p-4">
      <h2 className="mb-3 text-sm font-semibold text-zinc-700">{title}</h2>
      {data.length === 0 ? (
        <EmptyChartMessage />
      ) : (
        <div className="grid items-center gap-3 sm:grid-cols-[140px_1fr]">
          <ul className="space-y-1 text-xs text-zinc-500">
            {data.map((share) => (
              <li key={share.id} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: share.fill }} />
                {share.name}
              </li>
            ))}
          </ul>
          <ChartContainer config={chartConfig} className="mx-auto aspect-square h-56 w-full max-w-72">
            <PieChart>
              <ChartTooltip content={(props) => <WarehouseTip active={props.active} payload={props.payload} lines={lines} />} />
              <Pie data={data} dataKey="slice" nameKey="name" stroke="transparent" shape={grownSlice} label={outsideLabel} labelLine={false} isAnimationActive={false} />
            </PieChart>
          </ChartContainer>
        </div>
      )}
    </section>
  );
}

function WarehouseTip({
  active,
  payload,
  lines,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: Share }>;
  lines: { label: string; value: (share: Share) => string }[];
}) {
  const share = payload?.[0]?.payload;
  if (!active || !share) return null;
  return (
    <div className="grid min-w-36 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium text-foreground">{share.name}</p>
      {lines.map((line) => (
        <div key={line.label} className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">{line.label}</span>
          <span className="font-mono font-medium text-foreground tabular-nums">{line.value(share)}</span>
        </div>
      ))}
    </div>
  );
}

function grownSlice(props: PieSectorShapeProps) {
  const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill, isActive } = props;
  return <Sector cx={cx} cy={cy} innerRadius={innerRadius} outerRadius={isActive ? outerRadius + 8 : outerRadius} startAngle={startAngle} endAngle={endAngle} fill={fill} />;
}

function outsideLabel(props: { cx?: number; cy?: number; midAngle?: number; outerRadius?: number; name?: string | number }) {
  const { cx = 0, cy = 0, midAngle = 0, outerRadius = 0, name } = props;
  const rad = (-midAngle * Math.PI) / 180;
  const radius = outerRadius + 14;
  const x = cx + Math.cos(rad) * radius;
  const y = cy + Math.sin(rad) * radius;
  return (
    <text x={x} y={y} textAnchor={x > cx ? "start" : "end"} fill="var(--theme)" fontSize={11}>
      {name}
    </text>
  );
}

function amountText(value: number) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
