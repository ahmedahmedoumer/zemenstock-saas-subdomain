import { SymbolView } from "expo-symbols";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CashBars } from "@/components/dashboard-charts";
import { DateField } from "@/components/date-field";
import { FirstSteps } from "@/components/first-steps";
import { HeaderActions } from "@/components/header-actions";
import { Appear, BottomSheet, PressableScale } from "@/components/motion";
import { PaymentSheet, PaymentTarget } from "@/components/payment-sheet";
import { SelectField } from "@/components/select-field";
import { PayButton } from "@/components/trade-row";
import { Message, shadow } from "@/components/ui";
import { DashboardPoint, PaymentStatus, Product } from "@/lib/api";
import { useSyncStore } from "@/lib/offline/sync-store";
import { tr } from "@/lib/i18n-text";
import { usePackage } from "@/lib/package";
import { useScanPref } from "@/lib/scan-pref";
import { currentMonth, day, money, prettyDay, previousRange, recentRange, shortDay, todayRange } from "@/lib/format";
import { useDashboard, useProducts, useWarehouses } from "@/lib/queries";
import { useWide } from "@/lib/use-wide";
import { alertLevel, isLowStock, quantityOf } from "@/lib/stock";

const start = recentRange();
const tones = {
  green: { wash: "#e7f6ee", ink: "#178a48", mark: "#22a35a" },
  blue: { wash: "#e7f0fe", ink: "#1d4ed8", mark: "#3b82f6" },
  amber: { wash: "#fdf4e6", ink: "#b45309", mark: "#e39b2b" },
  purple: { wash: "#f3effe", ink: "#6d4ae0", mark: "#7c5cfc" },
  red: { wash: "#fdecec", ink: "#c62828", mark: "#ef5350" },
} as const;
const rankColors = ["#7c5cfc", "#22a35a", "#3b82f6", "#e39b2b", "#ef5350"];

export default function DashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scroll = useRef<{ scrollTo: (options: { y: number; animated: boolean }) => void } | null>(null);
  const pack = usePackage();
  const hideScanQr = useScanPref((state) => state.hidden);
  const canSell = pack.has("sales");
  const canBuy = pack.has("purchases");
  const warehouses = useWarehouses();
  const products = useProducts();
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  const [weekly, setWeekly] = useState(false);
  const [performers, setPerformers] = useState<"products" | "customers">("products");
  const [saleQuery, setSaleQuery] = useState("");
  const [saleStatus, setSaleStatus] = useState<"" | PaymentStatus>("");
  const [alertsY, setAlertsY] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const [paying, setPaying] = useState<PaymentTarget | null>(null);
  const rangeError = from > to ? tr("Start date must be on or before the end date.") : null;
  const prior = previousRange(from, to);
  const online = useSyncStore((state) => state.online);
  const dashboard = useDashboard({ from, to, warehouseId: warehouseId || undefined }, !rangeError);
  const previous = useDashboard({ from: prior.from, to: prior.to, warehouseId: warehouseId || undefined }, !rangeError);
  const report = dashboard.data;
  const warehouse = warehouseId || "";
  const lowStock = (products.data ?? [])
    .filter((product) => isLowStock(product, warehouse))
    .sort((left, right) => quantityOf(left, warehouse) - quantityOf(right, warehouse));
  const alerts = lowStock.slice(0, 5);
  const codes = useMemo(() => new Map((products.data ?? []).map((product) => [product.id, product.code])), [products.data]);
  const received = (report?.series ?? []).reduce((sum, point) => sum + point.received, 0);
  const sent = (report?.series ?? []).reduce((sum, point) => sum + point.sent, 0);
  const bars = weekly ? groupWeeks(report?.series ?? []) : report?.series ?? [];
  const topProducts = report?.topProducts ?? [];
  const topCustomers = report?.topCustomers ?? [];
  const peakProduct = Math.max(1, ...topProducts.map((item) => item.amount));
  const peakCustomer = Math.max(1, ...topCustomers.map((item) => item.amount));
  const sales = (report?.recentSales ?? []).filter((sale) => {
    const needle = saleQuery.trim().toLowerCase();
    if (needle && !`${sale.reference} ${sale.customer}`.toLowerCase().includes(needle)) return false;
    if (saleStatus && sale.paymentStatus !== saleStatus) return false;
    return true;
  });
  const week = recentRange();
  const month = currentMonth();
  const today = todayRange();
  const preset = from === today.from && to === today.to ? "today" : from === week.from && to === week.to ? "week" : from === month.from && to === month.to ? "month" : "";

  const stats = [
    { label: tr("Sales"), value: report?.sales ?? 0, previous: previous.data?.sales, tone: "green" as const, ios: "chart.line.uptrend.xyaxis", android: "trending_up", href: canSell ? "/sales" : undefined },
    { label: tr("Purchases"), value: report?.purchases ?? 0, previous: previous.data?.purchases, tone: "blue" as const, ios: "cart", android: "shopping_cart", href: canBuy ? "/purchases" : undefined },
    { label: tr("Sales return"), value: report?.salesReturn ?? 0, previous: previous.data?.salesReturn, tone: "amber" as const, ios: "arrow.uturn.backward", android: "undo", href: pack.has("sales-return") ? "/more/records/sale-returns" : undefined },
    { label: tr("Purchase return"), value: report?.purchasesReturn ?? 0, previous: previous.data?.purchasesReturn, tone: "purple" as const, ios: "arrow.uturn.forward", android: "redo", href: pack.has("purchase-return") ? "/more/records/purchase-returns" : undefined },
    { label: tr("Profit"), value: report?.profit ?? 0, previous: previous.data?.profit, tone: "green" as const, ios: "banknote", android: "payments" },
    { label: tr("Expenses"), value: report?.expenses ?? 0, previous: previous.data?.expenses, tone: "red" as const, ios: "creditcard", android: "receipt_long", href: pack.has("expenses") ? "/expenses" : undefined },
  ];

  return (
    <ScrollView
      ref={scroll as never}
      className="flex-1 bg-canvas"
      contentContainerClassName="items-center px-4 pb-10"
      contentContainerStyle={{ paddingTop: insets.top + 12 }}
      refreshControl={<RefreshControl refreshing={dashboard.isRefetching} onRefresh={() => void dashboard.refetch()} tintColor="#7c5cfc" />}
    >
      <View className="w-full max-w-[1120px] gap-4">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <Text className="text-[30px] font-bold leading-9 text-ink">{tr("Dashboard")}</Text>
          <Text className="mt-1 text-sm text-muted">
            {prettyDay(from)} – {prettyDay(to)}
            {online ? <Text className="font-semibold text-good">  ·  {dashboard.isFetching ? tr("Updating") : tr("Live")}</Text> : null}
          </Text>
        </View>
        <View className="flex-row gap-2.5">
          {(canSell || canBuy) && !hideScanQr ? (
            <PressableScale
              accessibilityLabel={tr("Scan barcode to create a sale or purchase")}
              onPress={() => setChoosing(true)}
              contentStyle={shadow}
              className="h-12 w-12 items-center justify-center rounded-2xl bg-brand"
            >
              <SymbolView name={{ ios: "barcode.viewfinder", android: "qr_code_scanner", web: "qr_code_scanner" }} tintColor="#ffffff" size={22} />
            </PressableScale>
          ) : null}
          <HeaderActions />
        </View>
      </View>

      <FirstSteps />

      <Appear index={3}>
        <View style={shadow} className="gap-3 rounded-3xl bg-card p-3">
          <SelectField
            label={tr("Warehouse")}
            value={warehouseId}
            placeholder={tr("All warehouses")}
            options={[{ id: "", title: tr("All warehouses") }, ...(warehouses.data ?? []).map((item) => ({ id: item.id, title: item.name }))]}
            onChange={(id) => setWarehouseId(id || null)}
          />
          <View className="flex-row rounded-2xl bg-canvas p-1">
            <Segment label={tr("Today")} selected={preset === "today"} onPress={() => { setFrom(today.from); setTo(today.to); }} />
            <Segment label={tr("7 days")} selected={preset === "week"} onPress={() => { setFrom(week.from); setTo(week.to); }} />
            <Segment label={tr("Month")} selected={preset === "month"} onPress={() => { setFrom(month.from); setTo(month.to); }} />
          </View>
          <View className="flex-row items-end gap-2">
            <DateField label={tr("From")} value={from} maximum={to} onChange={setFrom} />
            <DateField label={tr("To")} value={to} minimum={from} onChange={setTo} />
            <Pressable
              accessibilityLabel={tr("Reset filters")}
              onPress={() => {
                const range = recentRange();
                const unchanged = !warehouseId && from === range.from && to === range.to;
                setWarehouseId(null);
                setFrom(range.from);
                setTo(range.to);
                if (unchanged) void dashboard.refetch();
              }}
              className="mb-0.5 h-12 w-12 items-center justify-center rounded-2xl bg-ink active:opacity-70"
            >
              <SymbolView name={{ ios: "arrow.clockwise", android: "refresh", web: "refresh" }} tintColor="#ffffff" size={18} />
            </Pressable>
          </View>
        </View>
      </Appear>
      {rangeError ? <Text className="text-sm text-bad">{rangeError}</Text> : null}
      {dashboard.isError && !report ? <Message title={tr("Could not load the dashboard")} detail={dashboard.error.message} fill={false} /> : null}

      <View className="flex-row flex-wrap justify-between">
        {stats.map((stat, index) => (
          <StatCard
            key={stat.label}
            index={index}
            label={stat.label}
            value={money(stat.value)}
            change={changeLabel(stat.value, stat.previous)}
            tone={stat.tone}
            ios={stat.ios}
            android={stat.android}
            onPress={stat.href ? () => router.push(stat.href as never) : undefined}
          />
        ))}
      </View>

      {dashboard.isPending && !report ? (
        <View className="items-center py-8">
          <ActivityIndicator color="#7c5cfc" />
        </View>
      ) : null}

      <Appear index={4}>
        <View style={shadow} className="rounded-3xl bg-card p-4">
          <Text className="text-lg font-bold text-ink">{tr("Cash in and out")}</Text>
          <Text className="text-[13px] text-muted">{tr("Payments received and sent")}</Text>
          <View className="mb-3 mt-3 self-start flex-row rounded-full bg-canvas p-1">
            <Mode label={tr("Daily")} selected={!weekly} onPress={() => setWeekly(false)} />
            <Mode label={tr("Weekly")} selected={weekly} onPress={() => setWeekly(true)} />
          </View>
          <View className="mb-3 flex-row gap-2">
            <FlowBox label={tr("Received")} value={money(received)} wash="#e7f6ee" ink="#178a48" />
            <FlowBox label={tr("Sent")} value={money(sent)} wash="#fdecec" ink="#c62828" />
          </View>
          <Text className={`mb-3 text-sm font-semibold ${received - sent >= 0 ? "text-good" : "text-bad"}`}>{tr("Net cash flow {amount}", { amount: `${received - sent >= 0 ? "+" : ""}${money(received - sent)}` })}
          </Text>
          <CashBars series={bars} />
        </View>
      </Appear>

      <Appear index={5}>
        <View style={shadow} className="rounded-3xl bg-card p-4">
          <Text className="text-lg font-bold text-ink">{tr("Top performers")}</Text>
          <Text className="text-[13px] text-muted">{tr("Best sellers and customers")}</Text>
          <View className="my-3 flex-row rounded-2xl bg-canvas p-1">
            <Segment label={tr("Products")} selected={performers === "products"} onPress={() => setPerformers("products")} />
            <Segment label={tr("Customers")} selected={performers === "customers"} onPress={() => setPerformers("customers")} />
          </View>
          {performers === "products" ? (
            topProducts.length ? (
              topProducts.map((item, index) => (
                <RankRow
                  key={item.id}
                  title={item.name}
                  detail={tr("{code} · {qty} units", { code: codes.get(item.id) ?? "—", qty: trimCount(item.qty) })}
                  amount={money(item.amount)}
                  rank={`#${index + 1} Seller`}
                  width={item.amount / peakProduct}
                  color={rankColors[index % rankColors.length]}
                />
              ))
            ) : (
              <Text className="py-4 text-sm text-muted">{tr("No sales in this period.")}</Text>
            )
          ) : topCustomers.length ? (
            topCustomers.map((item, index) => (
              <RankRow
                key={item.id}
                title={item.name}
                detail={tr("Customer")}
                amount={money(item.amount)}
                rank={`#${index + 1} Buyer`}
                width={item.amount / peakCustomer}
                color={rankColors[index % rankColors.length]}
              />
            ))
          ) : (
            <Text className="py-4 text-sm text-muted">{tr("No customers in this period.")}</Text>
          )}
        </View>
      </Appear>

      <Appear index={6} onLayout={(event) => setAlertsY(event.nativeEvent.layout.y)}>
        <View style={shadow} className="rounded-3xl bg-card p-4">
          <View className="mb-3 flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-lg font-bold text-ink">{tr("Stock alerts")}</Text>
              <Text className="text-[13px] text-muted">{tr("Items at or below their minimum")}</Text>
            </View>
            <View className={`rounded-full px-2.5 py-1 ${lowStock.length ? "bg-bad/10" : "bg-good/15"}`}>
              <Text className={`text-xs font-semibold ${lowStock.length ? "text-bad" : "text-good"}`}>{lowStock.length ? tr("{count} to reorder", { count: lowStock.length }) : tr("All clear")}</Text>
            </View>
          </View>
          {alerts.length === 0 ? <Text className="text-sm text-muted">{tr("No products are at or below their stock alert.")}</Text> : null}
          {alerts.map((product) => {
            const qty = quantityOf(product, warehouse);
            const minimum = alertLevel(product, warehouse);
            const state = stockState(qty, minimum);
            return (
              <View key={product.id} className="border-t border-line py-3">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1">
                    <Text className="text-[15px] font-semibold text-ink">{product.name}</Text>
                    <Text className="text-[13px] text-muted">
                      {product.code} · {product.warehouseName}
                    </Text>
                  </View>
                  <View style={{ backgroundColor: state.wash }} className="rounded-full px-2 py-1">
                    <Text style={{ color: state.ink }} className="text-[11px] font-semibold">
                      {state.label}
                    </Text>
                  </View>
                </View>
                <View className="mt-2 flex-row items-center justify-between">
                  <Text className="text-[13px] text-muted">{tr("Min: {minimum}", { minimum: minimum ?? "—" })}</Text>
                  {canSell ? (
                    <Pressable
                      onPress={() => {
                        const low = product.stocks.find(
                          (stock) => stock.tracked && stock.stockAlert != null && stock.qty <= (stock.stockAlert ?? 0),
                        );
                        const params = new URLSearchParams({ product: product.id });
                        const target = warehouse || low?.warehouseId || product.warehouseId;
                        if (target) params.set("warehouse", target);
                        router.push(`/sales/new?${params.toString()}` as never);
                      }}
                      className="rounded-full bg-tint px-3 py-1.5 active:opacity-70"
                    >
                      <Text className="text-xs font-semibold text-brand">{tr("Reorder")}</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      </Appear>

      <Appear index={7}>
        <View style={shadow} className="rounded-3xl bg-card p-4">
          <View className="mb-3 flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-lg font-bold text-ink">{tr("Recent sales")}</Text>
              <Text className="text-[13px] text-muted">{tr("Open an invoice for the receipt")}</Text>
            </View>
            {canSell ? (
              <Pressable onPress={() => router.push("/sales/new")} className="rounded-full bg-brand px-3 py-2 active:opacity-80">
                <Text className="text-xs font-semibold text-white">{tr("New sale")}</Text>
              </Pressable>
            ) : null}
          </View>
          <TextInput
            value={saleQuery}
            onChangeText={setSaleQuery}
            placeholder={tr("Search invoice # or customer...")}
            placeholderTextColor="#9aa3b5"
            className="mb-3 rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm text-ink"
          />
          <View className="mb-2 flex-row gap-2">
            {(["", "paid", "partial", "pending"] as const).map((status) => (
              <Pressable key={status || "all"} onPress={() => setSaleStatus(status)} className={`rounded-full px-3 py-1.5 ${saleStatus === status ? "bg-ink" : "bg-canvas"}`}>
                <Text className={`text-xs font-semibold ${saleStatus === status ? "text-white" : "text-muted"}`}>
                  {status === "" ? tr("All") : status === "pending" ? tr("Due") : status[0].toUpperCase() + status.slice(1)}
                </Text>
              </Pressable>
            ))}
          </View>
          {sales.length === 0 ? <Text className="py-3 text-sm text-muted">{tr("No sales in this period.")}</Text> : null}
          {sales.map((sale) => (
            <Pressable key={sale.id} disabled={!canSell} onPress={() => router.push(`/sales/${sale.id}`)} className="border-t border-line py-3 active:opacity-70">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-[15px] font-semibold text-ink">#{sale.reference}</Text>
                  <Text className="text-[13px] text-muted">
                    {sale.customer}
                    {sale.date ? ` · ${shortDay(sale.date)} ${sale.date.slice(0, 4)}` : ""}
                  </Text>
                </View>
                <View className="items-end gap-1">
                  <Text className="text-[15px] font-semibold text-ink">{money(sale.total)}</Text>
                  <StatusPill status={sale.paymentStatus} />
                </View>
              </View>
              {canSell && sale.paymentStatus !== "paid" && sale.due > 0.001 ? (
                <PayButton due={sale.due} onPress={() => setPaying({ id: sale.id, reference: sale.reference, due: sale.due })} />
              ) : null}
            </Pressable>
          ))}
        </View>
      </Appear>
      </View>
      <PaymentSheet target={paying} onClose={() => setPaying(null)} />
      <CreateChoiceSheet
        visible={choosing}
        sale={canSell}
        purchase={canBuy}
        onClose={() => setChoosing(false)}
        onPick={(kind) => {
          setChoosing(false);
          router.push({ pathname: kind === "sale" ? "/sales/new" : "/purchases/new", params: { scan: "1" } });
        }}
      />
    </ScrollView>
  );
}

function CreateChoiceSheet({
  visible,
  sale,
  purchase,
  onClose,
  onPick,
}: {
  visible: boolean;
  sale: boolean;
  purchase: boolean;
  onClose: () => void;
  onPick: (kind: "sale" | "purchase") => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View className="px-4">
        <Text className="text-xl font-bold text-ink">{tr("Scan to create")}</Text>
        <Text className="mb-4 mt-1 text-sm text-muted">{tr("Pick what you are recording, then scan each product's barcode.")}</Text>
        {sale ? (
          <ChoiceRow
            title={tr("Create sale")}
            detail={tr("Scan items you are selling")}
            ios="cart.fill.badge.plus"
            android="point_of_sale"
            wash={tones.green.wash}
            mark={tones.green.mark}
            onPress={() => onPick("sale")}
          />
        ) : null}
        {purchase ? (
          <ChoiceRow
            title={tr("Create purchase")}
            detail={tr("Scan items you are receiving")}
            ios="shippingbox.fill"
            android="add_shopping_cart"
            wash={tones.blue.wash}
            mark={tones.blue.mark}
            onPress={() => onPick("purchase")}
          />
        ) : null}
        <Pressable onPress={onClose} className="mt-1 items-center rounded-2xl py-3.5 active:opacity-70">
          <Text className="text-base font-semibold text-muted">{tr("Cancel")}</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

function ChoiceRow({
  title,
  detail,
  ios,
  android,
  wash,
  mark,
  onPress,
}: {
  title: string;
  detail: string;
  ios: string;
  android: string;
  wash: string;
  mark: string;
  onPress: () => void;
}) {
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} style={{ marginBottom: 12 }} contentStyle={shadow} className="flex-row items-center gap-3 rounded-2xl bg-card p-4">
      <View style={{ backgroundColor: wash }} className="h-12 w-12 items-center justify-center rounded-2xl">
        <SymbolView name={{ ios: ios as "cart", android: android as "shopping_cart", web: android as "shopping_cart" }} tintColor={mark} size={24} />
      </View>
      <View className="flex-1">
        <Text className="text-base font-bold text-ink">{title}</Text>
        <Text className="text-[13px] text-muted">{detail}</Text>
      </View>
      <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} tintColor="#9aa3b5" size={18} />
    </PressableScale>
  );
}

function Segment({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className={`flex-1 items-center rounded-xl py-2 ${selected ? "bg-card" : ""}`}>
      <Text className={`text-sm font-semibold ${selected ? "text-ink" : "text-muted"}`}>{label}</Text>
    </Pressable>
  );
}

function Mode({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className={`rounded-full px-3 py-1.5 ${selected ? "bg-brand" : ""}`}>
      <Text className={`text-xs font-semibold ${selected ? "text-white" : "text-muted"}`}>{label}</Text>
    </Pressable>
  );
}

function FlowBox({ label, value, wash, ink }: { label: string; value: string; wash: string; ink: string }) {
  return (
    <View style={{ backgroundColor: wash }} className="flex-1 rounded-2xl px-3 py-3">
      <Text style={{ color: ink }} className="text-[11px] font-semibold uppercase">
        {label}
      </Text>
      <Text style={{ color: ink }} className="mt-1 text-base font-bold">
        {value}
      </Text>
    </View>
  );
}

function StatCard({
  index,
  label,
  value,
  change,
  tone,
  ios,
  android,
  onPress,
}: {
  index: number;
  label: string;
  value: string;
  change: string | null;
  tone: keyof typeof tones;
  ios: string;
  android: string;
  onPress?: () => void;
}) {
  const color = tones[tone];
  const down = change?.startsWith("-");
  const wide = useWide();
  return (
    <Appear index={index} style={{ width: wide ? "32%" : "48%", marginBottom: 12 }}>
      <PressableScale disabled={!onPress} onPress={onPress} contentStyle={shadow} className="rounded-2xl bg-card px-4 py-4">
        <View className="flex-row items-center justify-between">
          <View style={{ backgroundColor: color.wash }} className="h-10 w-10 items-center justify-center rounded-xl">
            <SymbolView name={{ ios: ios as "cart", android: android as "shopping_cart", web: android as "shopping_cart" }} tintColor={color.mark} size={20} />
          </View>
          {change ? (
            <View className={`rounded-full px-2 py-0.5 ${down ? "bg-bad/10" : "bg-good/10"}`}>
              <Text className={`text-xs font-bold ${down ? "text-bad" : "text-good"}`}>{change}</Text>
            </View>
          ) : null}
        </View>
        <Text className="mt-3 text-[13px] font-semibold text-muted">{label}</Text>
        <Text className="mt-0.5 text-xl font-bold text-ink" numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
      </PressableScale>
    </Appear>
  );
}

function RankRow({
  title,
  detail,
  amount,
  rank,
  width,
  color,
}: {
  title: string;
  detail: string;
  amount: string;
  rank: string;
  width: number;
  color: string;
}) {
  return (
    <View className="mb-3">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <Text className="text-sm font-semibold text-ink" numberOfLines={1}>
            {title}
          </Text>
          <Text className="text-[13px] text-muted">{detail}</Text>
        </View>
        <View className="items-end">
          <Text className="text-[15px] font-semibold text-ink">{amount}</Text>
          <Text style={{ color }} className="text-[11px] font-semibold">
            {rank}
          </Text>
        </View>
      </View>
      <View className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas">
        <View style={{ width: `${Math.max(width * 100, 4)}%`, backgroundColor: color }} className="h-full rounded-full" />
      </View>
    </View>
  );
}

function StatusPill({ status }: { status: PaymentStatus }) {
  const paid = status === "paid";
  const partial = status === "partial";
  const wash = paid ? "#e7f6ee" : partial ? "#fdf4e6" : "#fdecec";
  const ink = paid ? "#178a48" : partial ? "#b45309" : "#c62828";
  return (
    <View style={{ backgroundColor: wash }} className="rounded-full px-2 py-1">
      <Text style={{ color: ink }} className="text-[11px] font-semibold">
        {paid ? tr("Paid") : partial ? tr("Partial") : tr("Due")}
      </Text>
    </View>
  );
}

function stockState(qty: number, alert: number | null) {
  if (qty <= 0) return { label: tr("Out of Stock: 0"), wash: "#fdecec", ink: "#c62828" };
  const left = trimCount(qty);
  if (alert != null && qty <= alert / 2) return { label: tr("Critical: {left} left", { left }), wash: "#fdecec", ink: "#c62828" };
  return { label: tr("Low: {left} left", { left }), wash: "#fff4e5", ink: "#b45309" };
}

function trimCount(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function changeLabel(current: number, previous: number | undefined) {
  if (previous == null) return null;
  if (previous === 0) return current === 0 ? "0.0%" : null;
  const value = ((current - previous) / Math.abs(previous)) * 100;
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

function groupWeeks(series: DashboardPoint[]) {
  const groups: DashboardPoint[] = [];
  for (const point of series) {
    const last = groups[groups.length - 1];
    if (!last || point.date >= plusDays(last.date, 7)) {
      groups.push({ ...point });
      continue;
    }
    last.received += point.received;
    last.sent += point.sent;
    last.sales += point.sales;
    last.purchases += point.purchases;
  }
  return groups;
}

function plusDays(iso: string, count: number) {
  const [year, month, date] = iso.split("-").map(Number);
  const value = new Date(year, (month || 1) - 1, date || 1);
  value.setDate(value.getDate() + count);
  return day(value);
}
