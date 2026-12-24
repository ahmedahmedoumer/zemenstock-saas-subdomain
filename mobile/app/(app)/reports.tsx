import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { Loading, Message, shadow } from "@/components/ui";
import { money, prettyDay, recentRange } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { useDashboard, usePeople, useProducts, usePurchases, useSales } from "@/lib/queries";
import { isLowStock, quantityOf } from "@/lib/stock";

const reports = [
  { id: "profit", get label() { return tr("Profit and loss"); } },
  { id: "alerts", get label() { return tr("Quantity alerts"); } },
  { id: "warehouse", get label() { return tr("Warehouse"); } },
  { id: "stock", get label() { return tr("Stock"); } },
  { id: "sale", get label() { return tr("Sales"); } },
  { id: "purchase", get label() { return tr("Purchases"); } },
  { id: "customer", get label() { return tr("Customers"); } },
  { id: "supplier", get label() { return tr("Suppliers"); } },
] as const;

type ReportId = (typeof reports)[number]["id"];

function ReportsScreen() {
  const [active, setActive] = useState<ReportId>("profit");
  const range = recentRange();
  const dashboard = useDashboard({ from: `${new Date().getFullYear()}-01-01`, to: range.to }, active === "profit");
  const products = useProducts(active === "alerts" || active === "stock" || active === "warehouse");
  const sales = useSales(active === "sale");
  const purchases = usePurchases(active === "purchase");
  const customers = usePeople("customer", active === "customer");
  const suppliers = usePeople("supplier", active === "supplier");

  const loading =
    (active === "profit" && dashboard.isPending) ||
    ((active === "alerts" || active === "stock" || active === "warehouse") && products.isPending) ||
    (active === "sale" && sales.isPending) ||
    (active === "purchase" && purchases.isPending) ||
    (active === "customer" && customers.isPending) ||
    (active === "supplier" && suppliers.isPending);

  const error =
    (active === "profit" && dashboard.error) ||
    (products.error && (active === "alerts" || active === "stock" || active === "warehouse") ? products.error : null) ||
    (active === "sale" ? sales.error : null) ||
    (active === "purchase" ? purchases.error : null) ||
    (active === "customer" ? customers.error : null) ||
    (active === "supplier" ? suppliers.error : null);

  const warehouseRows = useMemo(() => {
    const totals = new Map<string, number>();
    for (const product of products.data ?? []) {
      for (const stock of product.stocks) {
        if (!stock.tracked) continue;
        totals.set(stock.warehouseName, (totals.get(stock.warehouseName) ?? 0) + stock.qty);
      }
    }
    return [...totals.entries()].map(([name, qty]) => ({ name, qty }));
  }, [products.data]);

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="gap-3 p-4 pb-10">
      <View className="flex-row flex-wrap gap-2">
        {reports.map((report) => (
          <Pressable key={report.id} onPress={() => setActive(report.id)} className={`rounded-full px-3 py-2 ${active === report.id ? "bg-brand" : "bg-card"}`}>
            <Text className={`text-sm font-semibold ${active === report.id ? "text-white" : "text-ink"}`}>{report.label}</Text>
          </Pressable>
        ))}
      </View>
      {loading ? <Loading /> : null}
      {error ? <Message title={tr("Could not load this report")} detail={error.message} /> : null}
      {!loading && !error && active === "profit" && dashboard.data ? (
        <View style={shadow} className="gap-2 rounded-2xl bg-card p-4">
          <Text className="text-sm text-muted">
            {prettyDay(dashboard.data.from)} – {prettyDay(dashboard.data.to)}
          </Text>
          <Line label={tr("Sales")} value={money(dashboard.data.sales)} />
          <Line label={tr("Purchases")} value={money(dashboard.data.purchases)} />
          <Line label={tr("Sales return")} value={money(dashboard.data.salesReturn)} />
          <Line label={tr("Purchases return")} value={money(dashboard.data.purchasesReturn)} />
          <Line label={tr("Expenses")} value={money(dashboard.data.expenses)} />
          <Line label={tr("Profit")} value={money(dashboard.data.profit)} />
        </View>
      ) : null}
      {!loading && !error && active === "alerts"
        ? (products.data ?? [])
            .filter((product) => isLowStock(product, ""))
            .map((product) => (
              <Row key={product.id} title={product.name} detail={`${product.code} · ${quantityOf(product, "").toFixed(2)} ${product.unit}`} />
            ))
        : null}
      {!loading && !error && active === "stock"
        ? (products.data ?? []).map((product) => (
            <Row key={product.id} title={product.name} detail={`${product.code} · ${product.totalQty} ${product.unit} · ${money(product.price)}`} />
          ))
        : null}
      {!loading && !error && active === "warehouse"
        ? warehouseRows.map((row) => <Row key={row.name} title={row.name} detail={tr("{qty} on hand", { qty: row.qty })} />)
        : null}
      {!loading && !error && active === "sale"
        ? (sales.data ?? []).map((sale) => <Row key={sale.id} title={sale.reference} detail={`${sale.partyName} · ${money(sale.grandTotal)} · ${prettyDay(sale.date)}`} />)
        : null}
      {!loading && !error && active === "purchase"
        ? (purchases.data ?? []).map((purchase) => (
            <Row key={purchase.id} title={purchase.reference} detail={`${purchase.partyName} · ${money(purchase.grandTotal)} · ${prettyDay(purchase.date)}`} />
          ))
        : null}
      {!loading && !error && active === "customer"
        ? (customers.data ?? []).map((person) => <Row key={person.id} title={person.name} detail={tr("Due {due}", { due: money(person.due) })} />)
        : null}
      {!loading && !error && active === "supplier"
        ? (suppliers.data ?? []).map((person) => <Row key={person.id} title={person.name} detail={tr("Due {due}", { due: money(person.due) })} />)
        : null}
    </ScrollView>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between py-1">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className="text-base font-semibold text-ink">{value}</Text>
    </View>
  );
}

function Row({ title, detail }: { title: string; detail: string }) {
  return (
    <View style={shadow} className="rounded-2xl bg-card px-4 py-3">
      <Text className="text-base font-semibold text-ink">{title}</Text>
      <Text className="text-sm text-muted">{detail}</Text>
    </View>
  );
}

export default withModule("reports", ReportsScreen);
