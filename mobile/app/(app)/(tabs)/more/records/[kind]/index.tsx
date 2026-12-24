import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, View } from "react-native";
import { withRecordModule } from "@/components/module-gate";
import { ActionBar, Fab } from "@/components/fab";
import { DateField } from "@/components/date-field";
import { ExportColumnsSheet } from "@/components/export-columns-sheet";
import { FilterSheet, ListActions } from "@/components/filter-sheet";
import { FormSheet } from "@/components/form-sheet";
import { SelectField } from "@/components/select-field";
import { useInfinitePage } from "@/components/list-controls";
import { MoreBackButton } from "@/components/more-back";
import { Button, Field, Loading, Message, shadow } from "@/components/ui";
import { NamedRecord, createBank, deleteBank, getAdjustments, getBanks, getLedger, getPurchaseReturns, getQuotations, getSaleReturns, getTransactions, getTransfers } from "@/lib/api";
import {
  accountExportColumns,
  accountExportHeaders,
  accountExportRows,
  defaultAccountExportColumns,
  transactionsForAccount,
  type AccountExportColumn,
} from "@/lib/account-export";
import { money, prettyDay } from "@/lib/format";
import { tr, trMessage } from "@/lib/i18n-text";
import { usePeople, useWarehouses } from "@/lib/queries";
import { storefrontEnabled } from "@/lib/storefront";
import { exportCsv, exportPdf } from "@/lib/table-file";

const titles: Record<string, string> = {
  store: "Store",
  adjustments: "Adjustments",
  quotations: "Quotations",
  "sale-returns": "Sales returns",
  "purchase-returns": "Purchase returns",
  transfers: "Transfers",
  accounting: "Accounting",
  hrm: "HRM",
  sms: "SMS marketing",
};

const menus: Record<string, { title: string; detail: string }[]> = {
  store: [
    { get title() { return tr("Collections"); }, get detail() { return tr("Group products for the online store"); } },
    { get title() { return tr("Orders"); }, get detail() { return tr("Store orders are managed on the web"); } },
    { get title() { return tr("Online store"); }, get detail() { return tr("Catalog, banners, and shipping"); } },
  ],
  hrm: [
    { get title() { return tr("Mark attendance"); }, get detail() { return tr("Create a day's attendance on the web"); } },
    { get title() { return tr("Attendance list"); }, get detail() { return tr("Saved attendance days on the web"); } },
    { get title() { return tr("Attendance report"); }, get detail() { return tr("Attendance totals by date on the web"); } },
    { get title() { return tr("Request leave"); }, get detail() { return tr("Create a leave request on the web"); } },
    { get title() { return tr("Leave list"); }, get detail() { return tr("Leave requests are decided on the web"); } },
    { get title() { return tr("Leave report"); }, get detail() { return tr("Leave requests for a date range on the web"); } },
    { get title() { return tr("Create payroll"); }, get detail() { return tr("Set salaries and generate a month on the web"); } },
    { get title() { return tr("Payroll list"); }, get detail() { return tr("Pay runs are on the web"); } },
    { get title() { return tr("Payslips"); }, get detail() { return tr("Issued payslips are on the web"); } },
    { get title() { return tr("Payroll report"); }, get detail() { return tr("Pay lines for a date range on the web"); } },
  ],
  sms: [{ get title() { return tr("Campaigns"); }, get detail() { return tr("SMS campaigns are sent from the web"); } }],
};

const loaders = {
  adjustments: getAdjustments,
  quotations: getQuotations,
  transfers: getTransfers,
  "sale-returns": getSaleReturns,
  "purchase-returns": getPurchaseReturns,
  accounting: getTransactions,
};

const creatable = new Set(["adjustments", "quotations", "transfers", "sale-returns", "purchase-returns"]);

function RecordsScreen() {
  const params = useLocalSearchParams<{ kind: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const kind = Array.isArray(params.kind) ? params.kind[0] : params.kind;
  const load = kind && kind in loaders ? loaders[kind as keyof typeof loaders] : null;
  const records = useQuery({
    queryKey: ["records", kind],
    queryFn: () => (load ? load() : Promise.resolve([] as NamedRecord[])),
    enabled: Boolean(load),
  });

  useEffect(() => {
    navigation.setOptions({
      title: tr(titles[kind ?? ""] ?? "Records"),
      headerLeft: () => <MoreBackButton />,
    });
  }, [kind, navigation]);

  useEffect(() => {
    if (kind === "hrm") router.replace("/more/hrm" as never);
    if (kind === "store" && !storefrontEnabled()) router.replace("/more" as never);
  }, [kind, router]);

  if (kind === "hrm") return <Loading />;
  if (kind === "store" && !storefrontEnabled()) return <Loading />;

  if (kind && menus[kind]) {
    return (
      <ScrollView className="flex-1 bg-canvas" contentContainerClassName="gap-3 p-4 pb-10">
        <Text className="text-lg font-semibold text-ink">{tr(titles[kind] ?? "Records")}</Text>
        {menus[kind].map((item) => (
          <View key={item.title} style={shadow} className="rounded-2xl bg-card px-4 py-3">
            <Text className="text-base font-semibold text-ink">{item.title}</Text>
            <Text className="text-sm text-muted">{item.detail}</Text>
          </View>
        ))}
      </ScrollView>
    );
  }

  if (kind === "accounting") return <AccountsScreen />;

  if (records.isPending) return <Loading />;
  if (records.isError) return <Message title={tr("Could not load this list")} detail={records.error.message} />;

  const rows = records.data ?? [];
  return <RecordList kind={kind} title={tr(titles[kind ?? ""] ?? "Records")} rows={rows} onCreate={kind && creatable.has(kind) ? () => router.push(`/more/records/${kind}/new` as never) : null} />;
}

const emptyRecordFilter = { warehouseId: "", partyId: "", status: "", from: "", to: "" };

function RecordList({ kind, title, rows, onCreate }: { kind?: string; title: string; rows: NamedRecord[]; onCreate: (() => void) | null }) {
  const warehouses = useWarehouses();
  const customers = usePeople("customer", kind === "quotations");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(emptyRecordFilter);
  const [applied, setApplied] = useState(emptyRecordFilter);
  const canFilter = kind === "adjustments" || kind === "quotations" || kind === "transfers";
  const visibleRows = useMemo(() => {
    if (!canFilter) return rows;
    return rows.filter((record) => {
      if (applied.warehouseId) {
        const matchesWarehouse =
          record.warehouseId === applied.warehouseId ||
          record.fromWarehouseId === applied.warehouseId ||
          record.toWarehouseId === applied.warehouseId;
        if (!matchesWarehouse) return false;
      }
      if (applied.partyId && record.partyId !== applied.partyId) return false;
      if (applied.status && record.status !== applied.status) return false;
      const day = (record.date || record.createdAt || "").slice(0, 10);
      if (applied.from && day && day < applied.from) return false;
      if (applied.to && day && day > applied.to) return false;
      return true;
    });
  }, [applied, canFilter, rows]);
  const pages = useInfinitePage(visibleRows, `${kind ?? title}|${applied.warehouseId}|${applied.partyId}|${applied.status}|${applied.from}|${applied.to}`);
  const filtered = Object.values(applied).some(Boolean);
  const exportRows = visibleRows.map((record) => [
    record.reference || record.name || record.id,
    record.partyName ?? "",
    record.warehouseName || (record.fromWarehouseName && record.toWarehouseName ? `${record.fromWarehouseName} -> ${record.toWarehouseName}` : ""),
    record.status || record.paymentStatus || "",
    record.grandTotal != null ? record.grandTotal.toFixed(2) : record.amount != null ? record.amount.toFixed(2) : "",
    prettyDay(record.date || record.validUntil || record.createdAt),
  ]);

  async function onExport() {
    await exportPdf(title, ["Reference", "Party", "Warehouse", "Status", "Amount", "Date"], exportRows);
  }

  return (
    <View className="flex-1 bg-canvas">
      <View className="gap-2 px-4 pt-3">
        <Text className="text-lg font-semibold text-ink">{title}</Text>
        <ListActions
          onFilter={
            canFilter
              ? () => {
                  setDraft(applied);
                  setFilterOpen(true);
                }
              : undefined
          }
          filtered={filtered}
          onExport={() => void onExport()}
          onExcel={() => void exportCsv(title, ["Reference", "Party", "Warehouse", "Status", "Amount", "Date"], exportRows)}
        />
      </View>
      <FlatList
        className="flex-1"
        data={pages.visible}
        keyExtractor={(record) => record.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 88, gap: 12, flexGrow: 1 }}
        onEndReached={() => {
          if (pages.hasMore) pages.loadMore();
        }}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={kind === "accounting" ? <Text className="text-sm text-muted">{tr("Payments are recorded from sales, purchases, returns, and expenses.")}</Text> : undefined}
        ListEmptyComponent={<Text className="text-sm text-muted">{tr("Nothing here yet.")}</Text>}
        renderItem={({ item: record }) => (
          <View style={shadow} className="rounded-2xl bg-card px-4 py-3">
            <Text className="text-base font-semibold text-ink">{record.reference || record.name || record.partyName || record.id}</Text>
            <Text className="text-sm text-muted">{detail(record)}</Text>
          </View>
        )}
      />
      {onCreate ? (
        <ActionBar bottom={18}>
          <Fab onPress={onCreate} />
        </ActionBar>
      ) : null}
      {canFilter ? (
        <FilterSheet
          visible={filterOpen}
          title={tr("Filter {title}", { title: title.toLowerCase() })}
          onClose={() => setFilterOpen(false)}
          onApply={() => {
            setApplied(draft);
            setFilterOpen(false);
          }}
          onReset={() => {
            setDraft(emptyRecordFilter);
            setApplied(emptyRecordFilter);
          }}
        >
          {kind === "quotations" ? (
            <SelectField
              label={tr("Customer")}
              value={draft.partyId || null}
              placeholder={tr("All customers")}
              options={(customers.data ?? []).map((person) => ({ id: person.id, title: person.name }))}
              onChange={(partyId) => setDraft({ ...draft, partyId })}
              allowClear
            />
          ) : null}
          <SelectField
            label={tr("Warehouse")}
            value={draft.warehouseId || null}
            placeholder={tr("All warehouses")}
            options={(warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }))}
            onChange={(warehouseId) => setDraft({ ...draft, warehouseId })}
            allowClear
          />
          {kind === "quotations" || kind === "transfers" ? (
            <SelectField
              label={tr("Status")}
              value={draft.status || null}
              placeholder={tr("All statuses")}
              options={
                kind === "transfers"
                  ? [
                      { id: "pending", title: tr("Pending") },
                      { id: "approved", title: tr("Approved") },
                      { id: "rejected", title: tr("Rejected") },
                    ]
                  : [
                      { id: "draft", title: tr("Draft") },
                      { id: "sent", title: tr("Sent") },
                      { id: "accepted", title: tr("Accepted") },
                      { id: "cancelled", title: tr("Cancelled") },
                    ]
              }
              onChange={(status) => setDraft({ ...draft, status })}
              allowClear
            />
          ) : null}
          <DateField label={tr("From")} value={draft.from} onChange={(from) => setDraft({ ...draft, from })} />
          <DateField label={tr("To")} value={draft.to} onChange={(to) => setDraft({ ...draft, to })} />
        </FilterSheet>
      ) : null}
    </View>
  );
}

function AccountsScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const banks = useQuery({ queryKey: ["banks"], queryFn: getBanks });
  const ledger = useQuery({ queryKey: ["ledger"], queryFn: () => getLedger() });
  const [open, setOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [selected, setSelected] = useState<AccountExportColumn[]>([...defaultAccountExportColumns]);
  const [exportError, setExportError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [opening, setOpening] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => createBank({ name: name.trim(), accountNumber: accountNumber.trim(), openingBalance: Number(opening || 0) }),
    onSuccess: async () => {
      setOpen(false);
      setName("");
      setAccountNumber("");
      setOpening("");
      setError(null);
      await client.invalidateQueries({ queryKey: ["banks"] });
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteBank(id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["banks"] });
    },
  });

  if (banks.isPending || ledger.isPending) return <Loading />;
  if (banks.isError) return <Message title={tr("Could not load accounts")} detail={banks.error.message} />;
  if (ledger.isError) return <Message title={tr("Could not load accounts")} detail={ledger.error.message} />;

  function toggleColumn(column: string) {
    setSelected((current) =>
      current.includes(column as AccountExportColumn)
        ? current.filter((item) => item !== column)
        : [...current, column as AccountExportColumn],
    );
    setExportError(null);
  }

  function exportPayload() {
    const chosen = accountExportColumns.map((column) => column.id).filter((column) => selected.includes(column));
    if (!chosen.length) {
      setExportError("Choose at least one column");
      return null;
    }
    const accounts = banks.data ?? [];
    const rows = accountId ? transactionsForAccount(ledger.data ?? [], accounts, accountId) : (ledger.data ?? []);
    if (!rows.length) {
      setExportError("No transactions to export.");
      return null;
    }
    const account = accounts.find((bank) => bank.id === accountId);
    return {
      title: tr("{name} transactions", { name: account?.name ?? tr("All accounts") }),
      headers: accountExportHeaders(chosen),
      rows: accountExportRows(rows, accounts, chosen),
    };
  }

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView className="flex-1" contentContainerClassName="gap-3 p-4 pb-24">
        <Text className="text-lg font-semibold text-ink">{tr("Accounting")}</Text>
        <ListActions
          onExport={() => {
            setExportError(null);
            setExportOpen(true);
          }}
          onExcel={() => {
            setExportError(null);
            setExportOpen(true);
          }}
        />
        {(banks.data ?? []).length === 0 ? <Text className="text-sm text-muted">{tr("No accounts yet.")}</Text> : null}
        {(banks.data ?? []).map((bank) => (
          <Pressable key={bank.id} onPress={() => router.push(`/more/records/accounting/${bank.id}` as never)} style={shadow} className="rounded-2xl bg-card px-4 py-3">
            <Text className="text-base font-semibold text-ink">{bank.name}</Text>
            <Text className="text-sm text-muted">
              {bank.kind === "cash" ? tr("Cash") : tr("Bank")} · {bank.accountNumber || tr("No number")} · {money(bank.balance)}
            </Text>
            {bank.kind === "cash" ? null : (
              <Pressable onPress={() => remove.mutate(bank.id)} className="mt-2">
                <Text className="text-sm font-semibold text-bad">{tr("Delete")}</Text>
              </Pressable>
            )}
          </Pressable>
        ))}
      </ScrollView>
      <ActionBar>
        <Fab onPress={() => setOpen(true)} />
      </ActionBar>
      <ExportColumnsSheet
        visible={exportOpen}
        title={tr("Export transactions")}
        columns={[...accountExportColumns]}
        selected={selected}
        error={exportError}
        onClose={() => setExportOpen(false)}
        onToggle={toggleColumn}
        onSelectAll={() =>
          setSelected(selected.length === accountExportColumns.length ? [] : accountExportColumns.map((column) => column.id))
        }
        onPdf={() => {
          const payload = exportPayload();
          if (!payload) return;
          void exportPdf(payload.title, payload.headers, payload.rows);
          setExportOpen(false);
        }}
        onExcel={() => {
          const payload = exportPayload();
          if (!payload) return;
          void exportCsv(payload.title, payload.headers, payload.rows);
          setExportOpen(false);
        }}
      >
        <SelectField
          label={tr("Account")}
          value={accountId}
          placeholder={tr("All accounts")}
          options={(banks.data ?? []).map((bank) => ({ id: bank.id, title: bank.name }))}
          onChange={setAccountId}
          allowClear
        />
      </ExportColumnsSheet>
      <FormSheet visible={open} title={tr("Add bank")} onClose={() => setOpen(false)}>
        <Field label={tr("Bank name")} value={name} onChangeText={setName} />
        <Field label={tr("Account number")} value={accountNumber} onChangeText={setAccountNumber} />
        <Field label={tr("Opening balance, negative allowed")} value={opening} onChangeText={setOpening} />
        {error ? <Text className="text-sm text-bad">{trMessage(error)}</Text> : null}
        <Button label={save.isPending ? tr("Saving...") : tr("Save bank")} disabled={save.isPending} onPress={() => save.mutate()} />
      </FormSheet>
    </View>
  );
}

function detail(record: NamedRecord) {
  const parts = [
    record.partyName,
    record.warehouseName,
    record.fromWarehouseName && record.toWarehouseName ? `${record.fromWarehouseName} → ${record.toWarehouseName}` : null,
    record.status,
    record.paymentStatus,
    record.grandTotal != null ? money(record.grandTotal) : null,
    record.amount != null ? money(record.amount) : null,
    record.added != null ? `+${record.added} / -${record.reduced ?? 0}` : null,
    prettyDay(record.date || record.validUntil || record.createdAt),
  ].filter(Boolean);
  return parts.join(" · ");
}

export default withRecordModule(RecordsScreen);
