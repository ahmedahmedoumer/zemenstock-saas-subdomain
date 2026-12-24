import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { DateField } from "@/components/date-field";
import { ListActions } from "@/components/filter-sheet";
import { withModule } from "@/components/module-gate";
import { SelectField } from "@/components/select-field";
import { Loading, Message, Notice, shadow } from "@/components/ui";
import { prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { useWarehouses } from "@/lib/queries";
import { presetRange, type RangePreset, type ReportFilters } from "@/lib/report-range";
import { buildReport, type Report, type ReportId } from "@/lib/reports";
import { exportCsv, exportPdf } from "@/lib/table-file";

const reports: { id: ReportId; label: string }[] = [
  { id: "profit", get label() { return tr("Profit and loss"); } },
  { id: "sale", get label() { return tr("Sales"); } },
  { id: "purchase", get label() { return tr("Purchases"); } },
  { id: "sale-return", get label() { return tr("Sales return"); } },
  { id: "purchase-return", get label() { return tr("Purchases return"); } },
  { id: "expense", get label() { return tr("Expenses"); } },
  { id: "payment", get label() { return tr("Payments"); } },
  { id: "product", get label() { return tr("Products sold"); } },
  { id: "customer", get label() { return tr("Customers"); } },
  { id: "supplier", get label() { return tr("Suppliers"); } },
  { id: "warehouse", get label() { return tr("Warehouse"); } },
  { id: "stock", get label() { return tr("Stock"); } },
  { id: "alerts", get label() { return tr("Quantity alerts"); } },
];

const presets: { id: RangePreset; label: string }[] = [
  { id: "today", get label() { return tr("Today"); } },
  { id: "week", get label() { return tr("Last 7 days"); } },
  { id: "month", get label() { return tr("This month"); } },
  { id: "lastMonth", get label() { return tr("Last month"); } },
  { id: "year", get label() { return tr("This year"); } },
  { id: "all", get label() { return tr("All time"); } },
];

/** Kept while the app is open, so going back to the reports continues with the same period. */
let lastFilters: ReportFilters | null = null;

function ReportsScreen() {
  const wide = useWindowDimensions().width >= 900;
  const [active, setActive] = useState<ReportId>("profit");
  const [filters, setFilters] = useState<ReportFilters>(() => lastFilters ?? { ...presetRange("month"), warehouseId: "" });
  const warehouses = useWarehouses();
  const backwards = filters.from > filters.to;
  // Products under their alert level are a matter of now, whatever the dates.
  const dated = active !== "alerts";

  const report = useQuery({
    queryKey: ["reports", active, filters.from, filters.to, filters.warehouseId],
    queryFn: () => buildReport(active, filters),
    enabled: !backwards,
    placeholderData: keepPreviousData,
  });

  function change(next: Partial<ReportFilters>) {
    const all = { ...filters, ...next };
    lastFilters = all;
    setFilters(all);
  }

  const warehouse = warehouses.data?.find((item) => item.id === filters.warehouseId)?.name;
  const title = useMemo(() => {
    const name = reports.find((item) => item.id === active)?.label ?? "";
    return [name, dated ? `${filters.from} – ${filters.to}` : null, warehouse].filter(Boolean).join(" · ");
  }, [active, dated, filters.from, filters.to, warehouse]);

  const data = backwards || report.isPlaceholderData ? undefined : report.data;
  const exported = (data: Report) => [
    ...data.rows.map((row) => row.cells),
    ...data.totals.map(([label, value]) => [label, ...Array<string>(Math.max(data.headers.length - 2, 0)).fill(""), value]),
  ];

  const header = (
    <View className="gap-3">
      <ScrollView horizontal={!wide} showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", flexWrap: wide ? "wrap" : "nowrap", gap: 8 }}>
        {reports.map((item) => (
          <Chip key={item.id} label={item.label} selected={active === item.id} onPress={() => setActive(item.id)} />
        ))}
      </ScrollView>
      <View style={shadow} className="gap-3 rounded-2xl bg-card p-4">
        {dated ? (
          <>
            <View className="flex-row flex-wrap gap-2">
              {presets.map((item) => {
                const range = presetRange(item.id);
                return (
                  <Chip
                    key={item.id}
                    small
                    label={item.label}
                    selected={range.from === filters.from && range.to === filters.to}
                    onPress={() => change(range)}
                  />
                );
              })}
            </View>
            <View className="flex-row gap-3">
              <DateField label={tr("From")} value={filters.from} onChange={(from) => change({ from })} />
              <DateField label={tr("To")} value={filters.to} onChange={(to) => change({ to })} />
            </View>
          </>
        ) : null}
        <SelectField
          label={tr("Warehouse")}
          value={filters.warehouseId || null}
          placeholder={tr("All warehouses")}
          options={(warehouses.data ?? []).map((item) => ({ id: item.id, title: item.name }))}
          onChange={(warehouseId) => change({ warehouseId })}
          allowClear
        />
        {backwards ? <Notice text={tr("The start date must be before the end date.")} /> : null}
      </View>
      {data ? (
        <ListActions
          onExport={() => void exportPdf(title, data.headers, exported(data))}
          onExcel={() => void exportCsv(title, data.headers, exported(data))}
        />
      ) : null}
      {report.error && !backwards ? <Message fill={false} title={tr("Could not load this report")} detail={report.error.message} /> : null}
      {!data && !report.error && !backwards ? <View className="py-10"><Loading /></View> : null}
      {data?.note ? <Text className="text-sm text-muted">{data.note}</Text> : null}
      {data?.totals.length ? (
        <View style={shadow} className="flex-row flex-wrap gap-x-8 gap-y-2 rounded-2xl bg-card p-4">
          {data.totals.map(([label, value]) => (
            <View key={label}>
              <Text className="text-[13px] text-muted">{label}</Text>
              <Text className="text-lg font-bold text-ink">{value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {data && active === "profit" ? (
        <Text className="text-sm text-muted">{`${prettyDay(filters.from)} – ${prettyDay(filters.to)}`}</Text>
      ) : null}
      {wide && data?.rows.length ? <TableRow cells={data.headers} heading /> : null}
    </View>
  );

  return (
    <FlatList
      className="flex-1 bg-canvas"
      contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: wide ? 0 : 12 }}
      data={data?.rows ?? []}
      keyExtractor={(row) => row.id}
      ListHeaderComponent={header}
      ListEmptyComponent={data ? <Message fill={false} title={tr("Nothing in this period.")} /> : undefined}
      renderItem={({ item }) => (wide ? <TableRow cells={item.cells} /> : <CardRow headers={data?.headers ?? []} cells={item.cells} />)}
    />
  );
}

function Chip({ label, selected, small, onPress }: { label: string; selected: boolean; small?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`rounded-full px-3 ${small ? "border border-line py-1.5" : "py-2"} ${selected ? "bg-brand" : "bg-card"}`}
    >
      <Text className={`font-semibold ${small ? "text-[13px]" : "text-sm"} ${selected ? "text-white" : "text-ink"}`}>{label}</Text>
    </Pressable>
  );
}

/** The first cell names the row. The others follow with their headings. */
function CardRow({ headers, cells }: { headers: string[]; cells: string[] }) {
  const [title, ...rest] = cells;
  return (
    <View style={shadow} className="rounded-2xl bg-card px-4 py-3">
      <Text className="text-base font-semibold text-ink">{title}</Text>
      {rest.map((cell, index) =>
        cell ? (
          <View key={headers[index + 1]} className="flex-row justify-between gap-3 pt-1">
            {rest.length > 1 ? <Text className="text-sm text-muted">{headers[index + 1]}</Text> : null}
            <Text className="flex-shrink text-sm font-medium text-ink">{cell}</Text>
          </View>
        ) : null,
      )}
    </View>
  );
}

function TableRow({ cells, heading }: { cells: string[]; heading?: boolean }) {
  return (
    <View className={`flex-row gap-3 px-4 py-3 ${heading ? "rounded-t-2xl bg-tint" : "border-b border-line bg-card"}`}>
      {cells.map((cell, index) => (
        <Text key={index} className={`flex-1 text-sm ${heading ? "font-semibold text-muted" : index === 0 ? "font-semibold text-ink" : "text-ink"}`}>
          {cell}
        </Text>
      ))}
    </View>
  );
}

export default withModule("reports", ReportsScreen);
