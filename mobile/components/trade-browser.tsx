import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Linking, Pressable, Text, TextInput, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { SymbolView } from "expo-symbols";
import { ActionBar, Fab } from "@/components/fab";
import { BarcodeScanner, ScanFeedback } from "@/components/barcode-scanner";
import { FilterSheet, ListActions } from "@/components/filter-sheet";
import { ImportSheet, useInfinitePage } from "@/components/list-controls";
import { PaymentSheet, PaymentTarget } from "@/components/payment-sheet";
import { SelectField } from "@/components/select-field";
import { Field, Loading, Message } from "@/components/ui";
import { TradeRow, filterTrades } from "@/components/trade-row";
import { PaymentStatus, Product, Trade, deletePurchase, deleteSale } from "@/lib/api";
import { tr, trMessage } from "@/lib/i18n-text";
import { queryKeys, usePeople, useProducts, usePurchases, useSales, useWarehouses } from "@/lib/queries";
import { useScanPref } from "@/lib/scan-pref";
import { purchaseImport, saleImport } from "@/lib/samples";
import { exportPdf, exportCsv } from "@/lib/table-file";

const empty = { reference: "", partyId: "", warehouseId: "", status: "" as "" | PaymentStatus };

export function TradeBrowser({ kind }: { kind: "sale" | "purchase" }) {
  const sales = useSales(kind === "sale");
  const purchases = usePurchases(kind === "purchase");
  const queryResult = kind === "sale" ? sales : purchases;
  const people = usePeople(kind === "sale" ? "customer" : "supplier");
  const warehouses = useWarehouses();
  const products = useProducts();
  const client = useQueryClient();
  const router = useRouter();
  const hideScanQr = useScanPref((state) => state.hidden);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [applied, setApplied] = useState(empty);
  const [paying, setPaying] = useState<PaymentTarget | null>(null);
  const party = kind === "sale" ? "Customer" : "Supplier";
  const rows = useMemo(() => {
    return filterTrades(queryResult.data ?? [], search).filter((trade) => {
      if (applied.reference && !trade.reference.toLowerCase().includes(applied.reference.toLowerCase())) return false;
      if (applied.partyId && trade.partyId !== applied.partyId) return false;
      if (applied.warehouseId && trade.warehouseId !== applied.warehouseId) return false;
      if (applied.status && trade.paymentStatus !== applied.status) return false;
      return true;
    });
  }, [applied, queryResult.data, search]);
  const sample = kind === "sale" ? saleImport : purchaseImport;
  const pages = useInfinitePage(rows, `${search}|${applied.reference}|${applied.partyId}|${applied.warehouseId}|${applied.status}`);
  const noun = kind === "sale" ? tr("Sale") : tr("Purchase");

  function openPayment(item: Trade, mode: "add" | "show") {
    setPaying({ id: item.id, reference: item.reference, due: item.due, kind, mode });
  }

  function scanProduct(code: string): ScanFeedback {
    if (products.isPending) return { ok: false, text: tr("Products are still loading.") };
    const product = findProductByCode(products.data ?? [], code);
    if (!product) return { ok: false, text: tr("No product with code {code}", { code }) };
    setScanning(false);
    const warehouseId = kind === "sale" ? product.stocks.find((stock) => stock.tracked && stock.qty > 0)?.warehouseId : product.warehouseId;
    router.push({
      pathname: kind === "sale" ? "/sales/new" : "/purchases/new",
      params: warehouseId ? { product: product.id, warehouse: warehouseId } : { product: product.id },
    });
    return { ok: true, text: tr("Selected {name}", { name: product.name }) };
  }

  function sendMail(item: Trade) {
    const subject = `${noun} ${item.reference}`;
    const body = `${noun} ${item.reference}\n${item.partyName}\n${item.warehouseName}\n${tr("Total")} ${item.grandTotal.toFixed(2)}\n${tr("Paid")} ${item.paidAmount.toFixed(2)}\n${tr("Due")} ${item.due.toFixed(2)}`;
    void Linking.openURL(`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
  }

  function remove(item: Trade) {
    Alert.alert(tr("Delete {reference}?", { reference: item.reference }), kind === "sale" ? tr("This removes the sale and its payments.") : tr("This removes the purchase and its payments."), [
      { text: tr("Cancel"), style: "cancel" },
      {
        text: tr("Delete"),
        style: "destructive",
        onPress: () => {
          void (kind === "sale" ? deleteSale(item.id) : deletePurchase(item.id))
            .then(() => client.invalidateQueries({ queryKey: kind === "sale" ? queryKeys.sales : queryKeys.purchases }))
            .catch((cause: unknown) => Alert.alert(tr("Could not delete"), trMessage(cause instanceof Error ? cause.message : "Try again.")));
        },
      },
    ]);
  }

  async function onExcel() {
    const header = ["Date", "Reference", party, "Warehouse", "Status", "Grand Total", "Paid", "Due", "Payment Status"];
    await exportCsv(
      kind === "sale" ? "Sales" : "Purchases",
      header,
      rows.map((trade) => [trade.date, trade.reference, trade.partyName, trade.warehouseName, trade.fulfillmentStatus ?? "", trade.grandTotal.toFixed(2), trade.paidAmount.toFixed(2), trade.due.toFixed(2), trade.paymentStatus]),
    );
  }

  async function onExport() {
    await exportPdf(
      kind === "sale" ? "Sales" : "Purchases",
      ["Date", "Reference", party, "Warehouse", "Grand Total", "Paid", "Due", "Payment Status"],
      rows.map((trade) => [
        trade.date,
        trade.reference,
        trade.partyName,
        trade.warehouseName,
        trade.grandTotal.toFixed(2),
        trade.paidAmount.toFixed(2),
        trade.due.toFixed(2),
        trade.paymentStatus,
      ]),
    );
  }

  if (queryResult.isPending) return <Loading />;
  if (queryResult.isError) return <Message title={kind === "sale" ? tr("Could not load sales") : tr("Could not load purchases")} detail={queryResult.error.message} />;

  return (
    <View className="flex-1 bg-canvas">
      <View className="gap-2 px-4 pt-3">
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={kind === "sale" ? tr("Search sales") : tr("Search purchases")}
          placeholderTextColor="#9aa3b5"
          className="rounded-xl border border-line bg-card px-3 py-3 text-base text-ink"
        />
        <ListActions
          onFilter={() => setOpen(true)}
          onImport={() => setImporting(true)}
          onExport={() => void onExport()}
          onExcel={() => void onExcel()}
          filtered={Object.values(applied).some(Boolean)}
        />
      </View>
      <FlashList
        style={{ flex: 1 }}
        data={pages.visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
        refreshing={queryResult.isRefetching}
        onRefresh={() => void queryResult.refetch()}
        onEndReached={() => {
          if (pages.hasMore) pages.loadMore();
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={<Message title={kind === "sale" ? tr("No sales yet") : tr("No purchases yet")} fill={false} />}
        renderItem={({ item }) => (
          <TradeRow
            trade={item}
            onPress={() => router.push(kind === "sale" ? `/sales/${item.id}` : `/purchases/${item.id}`)}
            onPay={item.due > 0.001 ? () => openPayment(item, "add") : undefined}
            actions={[
              {
                label: kind === "sale" ? tr("Sale detail") : tr("Purchase detail"),
                onPress: () => router.push(kind === "sale" ? `/sales/${item.id}` : `/purchases/${item.id}`),
              },
              {
                label: kind === "sale" ? tr("Edit sale") : tr("Edit purchase"),
                onPress: () => router.push((kind === "sale" ? `/sales/edit?id=${encodeURIComponent(item.id)}` : `/purchases/edit?id=${encodeURIComponent(item.id)}`) as never),
              },
              {
                label: kind === "sale" ? tr("Sale return") : tr("Purchase return"),
                onPress: () =>
                  router.push(
                    (kind === "sale"
                      ? `/more/records/sale-returns/new?source=${encodeURIComponent(item.id)}`
                      : `/more/records/purchase-returns/new?source=${encodeURIComponent(item.id)}`) as never,
                  ),
              },
              { label: tr("Show payments"), onPress: () => openPayment(item, "show") },
              ...(item.due > 0.001 ? [{ label: tr("Create payment"), onPress: () => openPayment(item, "add") }] : []),
              {
                label: tr("Download PDF"),
                onPress: () =>
                  void exportPdf(
                    item.reference,
                    ["Reference", party, "Warehouse", "Total", "Paid", "Due"],
                    [[item.reference, item.partyName, item.warehouseName, item.grandTotal.toFixed(2), item.paidAmount.toFixed(2), item.due.toFixed(2)]],
                  ),
              },
              { label: tr("Send by email"), onPress: () => sendMail(item) },
              { label: kind === "sale" ? tr("Delete sale") : tr("Delete purchase"), danger: true, onPress: () => remove(item) },
            ]}
          />
        )}
      />
      {hideScanQr ? null : (
        <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0 z-10 items-center pb-3 pt-2">
          <Pressable
            accessibilityLabel={kind === "sale" ? tr("Scan QR to create a sale") : tr("Scan QR to create a purchase")}
            onPress={() => setScanning(true)}
            className="min-h-12 flex-row items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 active:opacity-80"
          >
            <SymbolView name={{ ios: "qrcode.viewfinder", android: "qr_code_scanner", web: "qr_code_scanner" }} tintColor="#ffffff" size={20} />
            <Text className="text-base font-semibold text-white">{tr("Scan QR")}</Text>
          </Pressable>
        </View>
      )}
      <ActionBar bottom={18}>
        <Fab onPress={() => router.push(kind === "sale" ? "/sales/new" : "/purchases/new")} />
      </ActionBar>
      <FilterSheet
        visible={open}
        title={kind === "sale" ? tr("Filter sales") : tr("Filter purchases")}
        onClose={() => setOpen(false)}
        onApply={() => {
          setApplied(draft);
          setOpen(false);
        }}
        onReset={() => {
          setDraft(empty);
          setApplied(empty);
        }}
      >
        <Field label={tr("Reference")} value={draft.reference} onChangeText={(reference) => setDraft({ ...draft, reference })} />
        <SelectField
          label={tr(party)}
          value={draft.partyId || null}
          placeholder={kind === "sale" ? tr("All customers") : tr("All suppliers")}
          options={(people.data ?? []).map((person) => ({ id: person.id, title: person.name }))}
          onChange={(partyId) => setDraft({ ...draft, partyId })}
          allowClear
        />
        <SelectField
          label={tr("Warehouse")}
          value={draft.warehouseId || null}
          placeholder={tr("All warehouses")}
          options={(warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }))}
          onChange={(warehouseId) => setDraft({ ...draft, warehouseId })}
          allowClear
        />
        <Text className="text-sm font-medium text-muted">{tr("Payment status")}</Text>
        <View className="flex-row flex-wrap gap-2">
          {(["", "paid", "partial", "pending"] as const).map((status) => (
            <Pressable key={status || "all"} onPress={() => setDraft({ ...draft, status })} className={`rounded-full px-3 py-2 ${draft.status === status ? "bg-brand" : "bg-card"}`}>
              <Text className={`text-sm font-semibold capitalize ${draft.status === status ? "text-white" : "text-ink"}`}>
                {status === "" ? tr("All") : status === "pending" ? tr("Unpaid") : tr(status)}
              </Text>
            </Pressable>
          ))}
        </View>
      </FilterSheet>
      <ImportSheet
        visible={importing}
        title={kind === "sale" ? tr("Import sales") : tr("Import purchases")}
        columns={sample.columns}
        sampleName={sample.name}
        sampleCsv={sample.csv}
        path={sample.path}
        onClose={() => setImporting(false)}
        onImported={() => void client.invalidateQueries({ queryKey: kind === "sale" ? queryKeys.sales : queryKeys.purchases })}
      />
      <PaymentSheet target={paying} onClose={() => setPaying(null)} />
      <BarcodeScanner
        visible={scanning && !hideScanQr}
        title={kind === "sale" ? tr("Scan QR for sale") : tr("Scan QR for purchase")}
        formats="all"
        onScan={scanProduct}
        onClose={() => setScanning(false)}
      />
    </View>
  );
}

function findProductByCode(products: Product[], code: string) {
  const needle = code.trim().toLowerCase();
  if (!needle) return null;
  return products.find((product) => product.code.trim().toLowerCase() === needle) ?? null;
}
