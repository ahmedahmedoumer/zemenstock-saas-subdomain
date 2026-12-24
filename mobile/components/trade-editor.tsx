import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import * as DocumentPicker from "expo-document-picker";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { BarcodeScanner, ScanFeedback } from "@/components/barcode-scanner";
import { PartyField } from "@/components/party-field";
import { SelectField } from "@/components/select-field";
import { Button, Field, FormFooter, Loading, Message, Notice, shadow } from "@/components/ui";
import { PaymentStatus, Product, Trade, TradeInput, createPurchase, createSale, getBanks, getCompanySettings, getPurchase, getSale, updatePurchase, updateSale, uploadPayslip } from "@/lib/api";
import { day, money } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { warehouseQty } from "@/lib/stock";
import { queryKeys, useProducts, useWarehouses } from "@/lib/queries";
import { playScanSuccessBeep } from "@/lib/scan-beep";
import { useScanPref } from "@/lib/scan-pref";

type Kind = "sale" | "purchase";
type OrderStatus = "pending" | "ordered" | "completed" | "delivered" | "received";
type Line = { key: string; productId: string; name?: string; qty: string; price: string; discount: string; tax: string; taxType: "inclusive" | "exclusive" };
type PayLeg = { key: string; method: "cash" | "bank"; amount: string; bankId: string; fileName: string; file: { uri: string; name: string; mimeType?: string } | null };

function blankLine(): Line {
  return { key: `${Date.now()}-${Math.random()}`, productId: "", qty: "1", price: "", discount: "0", tax: "0", taxType: "exclusive" };
}

export function TradeEditor({
  kind,
  scan = false,
  productId,
  warehouseId: seedWarehouseId,
  editingId,
  onDone,
}: {
  kind: Kind;
  scan?: boolean;
  productId?: string;
  warehouseId?: string;
  editingId?: string;
  onDone: () => void;
}) {
  const hideScanQr = useScanPref((state) => state.hidden);
  const [scanning, setScanning] = useState(scan);
  const warehouses = useWarehouses();
  const products = useProducts();
  const banks = useQuery({ queryKey: ["banks"], queryFn: getBanks });
  const existing = useQuery({
    queryKey: kind === "sale" ? queryKeys.sale(editingId ?? "") : queryKeys.purchase(editingId ?? ""),
    queryFn: () => (kind === "sale" ? getSale(editingId!) : getPurchase(editingId!)),
    enabled: Boolean(editingId),
  });
  const company = useQuery({ queryKey: ["company-settings"], queryFn: getCompanySettings });
  const charges = company.data?.taxDiscountEnabled !== false;
  const allowNegativeSale = company.data?.allowNegativeSale === true;
  const client = useQueryClient();
  const [partyId, setPartyId] = useState<string | null>(null);
  const [warehouseId, setWarehouseId] = useState<string | null>(seedWarehouseId ?? null);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(kind === "purchase" ? "pending" : "paid");
  const [method, setMethod] = useState<"cash" | "bank">("cash");
  const [paidAmount, setPaidAmount] = useState("");
  const [bankId, setBankId] = useState<string | null>(null);
  const [payslip, setPayslip] = useState<{ uri: string; name: string; mimeType?: string } | null>(null);
  const [orderStatus, setOrderStatus] = useState<OrderStatus>(kind === "purchase" ? "received" : "completed");
  const [date, setDate] = useState(day(new Date()));
  const [notes, setNotes] = useState("");
  const [orderDiscount, setOrderDiscount] = useState("0");
  const [productQuery, setProductQuery] = useState("");
  const [legs, setLegs] = useState<PayLeg[]>([{ key: "pay-1", method: "cash", amount: "", bankId: "", fileName: "", file: null }]);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const overAlert = useRef("");
  const [seeded, setSeeded] = useState(false);
  const [filled, setFilled] = useState(!editingId);

  const catalog = useMemo(() => new Map((products.data ?? []).map((product) => [product.id, product])), [products.data]);
  useEffect(() => {
    const settings = company.data;
    if (!settings) return;
    if (kind === "sale" && settings.defaultCustomerId) setPartyId((current) => current ?? settings.defaultCustomerId);
    if (!seedWarehouseId && settings.defaultWarehouseId) setWarehouseId((current) => current ?? settings.defaultWarehouseId);
  }, [company.data, kind, seedWarehouseId]);
  useEffect(() => {
    if (seeded || !productId || !products.data?.length) return;
    const product = products.data.find((item) => item.id === productId);
    if (!product) return;
    const nextWarehouse = seedWarehouseId || warehouseId || product.stocks.find((stock) => stock.tracked && stock.qty > 0)?.warehouseId || null;
    const qty = kind === "sale" && !allowNegativeSale ? Math.min(1, saleRoom(product, "", nextWarehouse, [])) : 1;
    if (qty <= 0) {
      setError(`${product.name} only has 0.00 in this warehouse.`);
      setSeeded(true);
      return;
    }
    setLines([withProduct(blankLine(), product, product.id, qty)]);
    if (seedWarehouseId) setWarehouseId(seedWarehouseId);
    else if (!warehouseId) {
      const stocked = product.stocks.find((stock) => stock.tracked && stock.qty > 0)?.warehouseId;
      if (stocked) setWarehouseId(stocked);
    }
    setSeeded(true);
  }, [productId, products.data, seedWarehouseId, seeded, warehouseId]);
  const transferBanks = (banks.data ?? []).filter((bank) => bank.kind !== "cash");
  const total = lines.reduce((sum, line) => sum + linePayable(line), 0);
  const discountValue = Math.min(Math.max(Number(orderDiscount) || 0, 0), Number.isFinite(total) ? total : 0);
  const grandTotal = Number.isFinite(total) ? Math.round((total - discountValue) * 100) / 100 : 0;
  const salePaid =
    paymentStatus === "pending"
      ? 0
      : paymentStatus === "paid" && legs.length <= 1
        ? grandTotal
        : Math.round(legs.reduce((sum, leg) => sum + (Number(leg.amount) || 0), 0) * 100) / 100;
  const purchasePaid = paymentStatus === "pending" ? 0 : paymentStatus === "paid" ? grandTotal : Math.max(Number(paidAmount) || 0, 0);
  const paidNow = kind === "sale" ? salePaid : purchasePaid;
  const dueNow = Math.max(Math.round((grandTotal - paidNow) * 100) / 100, 0);

  useEffect(() => {
    if (hideScanQr) setScanning(false);
  }, [hideScanQr]);

  useEffect(() => {
    if (filled || !existing.data) return;
    const document = existing.data;
    setPartyId(document.partyId ?? null);
    setWarehouseId(document.warehouseId ?? null);
    setDate((document.date || "").slice(0, 10) || day(new Date()));
    setNotes(document.notes ?? "");
    setOrderDiscount(String(document.discount ?? 0));
    if (document.fulfillmentStatus) setOrderStatus(document.fulfillmentStatus as OrderStatus);
    setLines(document.lines.map((line) => lineFromTrade(line)));
    setFilled(true);
  }, [existing.data, filled]);

  const mutation = useMutation({
    mutationFn: (body: TradeInput) => {
      if (editingId) return kind === "sale" ? updateSale(editingId, body) : updatePurchase(editingId, body);
      return kind === "sale" ? createSale(body) : createPurchase(body);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: kind === "sale" ? queryKeys.sales : queryKeys.purchases }),
        editingId ? client.invalidateQueries({ queryKey: kind === "sale" ? queryKeys.sale(editingId) : queryKeys.purchase(editingId) }) : Promise.resolve(),
        client.invalidateQueries({ queryKey: queryKeys.products }),
        client.invalidateQueries({ queryKey: ["dashboard"] }),
        client.invalidateQueries({ queryKey: ["banks"] }),
      ]);
      onDone();
    },
    onError: (cause: Error) => setError(cause.message),
  });

  function saleRoom(product: Product, lineKey: string, warehouse: string | null, rows: Line[]) {
    let onHand = warehouseQty(product, warehouse);
    const document = existing.data;
    const stocked = document && (document.fulfillmentStatus === "completed" || document.fulfillmentStatus === "delivered");
    if (editingId && stocked && document.warehouseId === warehouse) {
      onHand += document.lines.filter((item) => item.productId === product.id).reduce((sum, item) => sum + Number(item.qty || 0), 0);
    }
    const others = rows
      .filter((item) => item.key !== lineKey && item.productId === product.id)
      .reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
    return Math.max(Math.round((onHand - others) * 100) / 100, 0);
  }

  function limitQty(raw: string, max: number) {
    if (raw === "" || raw === ".") return raw;
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= max + 0.0001) return raw;
    return String(max);
  }

  function tellOverStock(lineKey: string, name: string, raw: string, max: number) {
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= max + 0.0001) {
      if (overAlert.current === lineKey) overAlert.current = "";
      return;
    }
    const text = tr("{name} only has {qty} in this warehouse. Quantity set to {qty}.", { name, qty: max.toFixed(2) });
    setError(text);
    if (overAlert.current === lineKey) return;
    overAlert.current = lineKey;
    Alert.alert(tr("Not enough stock"), text);
  }

  function withProduct(line: Line, product: Product | undefined, productId: string, qty = 1): Line {
    const price = product ? (kind === "sale" ? product.price : product.cost) : null;
    const nextPrice = price == null || !Number.isFinite(price) ? 0 : price;
    const amounts = product ? lineTax(qty, nextPrice, product, charges) : { tax: 0, taxType: "exclusive" as const };
    return {
      ...line,
      productId,
      qty: String(qty),
      name: product?.name,
      price: price == null || !Number.isFinite(price) ? line.price : String(price),
      discount: line.discount || "0",
      tax: String(amounts.tax),
      taxType: amounts.taxType,
    };
  }

  function chooseProduct(key: string, productId: string) {
    const product = catalog.get(productId);
    setLines((current) =>
      current.map((line) => {
        if (line.key !== key) return line;
        const qty = kind === "sale" && !allowNegativeSale && product ? Math.min(1, saleRoom(product, key, warehouseId, current)) : 1;
        return withProduct(line, product, productId, qty);
      }),
    );
  }

  function scanProduct(code: string): ScanFeedback {
    const needle = code.toLowerCase();
    const product = (products.data ?? []).find((item) => item.code.trim().toLowerCase() === needle);
    if (!product) return { ok: false, text: tr("No product with code {code}", { code }) };
    if (kind === "sale" && !warehouseId) return { ok: false, text: tr("Choose a warehouse before scanning.") };
    const existing = lines.find((line) => line.productId === product.id);
    let qty = existing ? (Number(existing.qty) || 0) + 1 : 1;
    let limited = "";
    if (kind === "sale" && !allowNegativeSale) {
      const max = saleRoom(product, existing?.key ?? "", warehouseId, lines);
      if (qty > max + 0.0001) {
        limited = `${product.name} only has ${max.toFixed(2)} in this warehouse. Quantity set to ${max.toFixed(2)}.`;
        if (max <= 0 || (existing && (Number(existing.qty) || 0) >= max)) return { ok: false, text: limited };
        qty = max;
      }
    }
    if (existing) {
      update(existing.key, { qty: String(qty), ...taxPatch(product, String(qty), existing.price, charges) });
      return limited ? { ok: false, text: limited } : { ok: true, text: `${product.name} × ${qty}` };
    }
    const blank = lines.find((line) => !line.productId);
    setLines((current) =>
      blank
        ? current.map((line) => (line.key === blank.key ? withProduct(line, product, product.id, qty) : line))
        : [...current, withProduct(blankLine(), product, product.id, qty)],
    );
    return limited ? { ok: false, text: limited } : { ok: true, text: tr("Added {name}", { name: product.name }) };
  }

  function enterCode() {
    const code = productQuery.trim();
    if (!code) return;
    const result = scanProduct(code);
    setError(result.ok ? null : result.text);
    if (result.ok) {
      setProductQuery("");
      void playScanSuccessBeep();
    }
  }

  async function submit() {
    setError(null);
    if (!partyId || !warehouseId) {
      setError(kind === "sale" ? "Choose a customer and a warehouse." : "Choose a supplier and a warehouse.");
      return;
    }
    const parsed = lines.filter((line) => line.productId);
    if (!parsed.length) {
      setError("Add at least one product.");
      return;
    }
    if (kind === "sale" && !allowNegativeSale && (orderStatus === "completed" || orderStatus === "delivered")) {
      for (const line of parsed) {
        const product = catalog.get(line.productId);
        const qty = Number(line.qty);
        const available = product ? saleRoom(product, line.key, warehouseId, parsed) : 0;
        if (!product || available <= 0) {
          setError("Choose a product with stock in this warehouse.");
          return;
        }
        if (!Number.isFinite(qty) || qty <= 0) {
          setError("Enter a quantity greater than zero.");
          return;
        }
        if (qty > available + 0.0001) {
          setError(`${product.name} only has ${available.toFixed(2)} in this warehouse.`);
          return;
        }
      }
    }
    const body: TradeInput = {
      partyId,
      warehouseId,
      paymentStatus,
      paymentMethod: kind === "sale" || paymentStatus === "pending" ? null : method,
      bankId: kind === "purchase" && paymentStatus !== "pending" && method === "bank" ? bankId : null,
      paidAmount: kind === "purchase" && paymentStatus === "partial" ? Number(paidAmount) : kind === "purchase" && paymentStatus === "paid" ? grandTotal : undefined,
      fulfillmentStatus: orderStatus,
      discount: discountValue,
      notes: notes.trim() || null,
      date,
      lines: parsed.map((line) => ({
        productId: line.productId,
        qty: Number(line.qty),
        unitPrice: Number(line.price),
        discount: Math.max(Number(line.discount) || 0, 0),
        unit: tradeUnit(catalog.get(line.productId), kind),
        tax: charges ? Number(line.tax) || 0 : 0,
        taxType: charges ? line.taxType : "exclusive",
      })),
    };
    if (!editingId && kind === "purchase" && paymentStatus !== "pending") {
      if (method === "bank" && !bankId) {
        setError("Choose a bank for the transfer.");
        return;
      }
      if (paymentStatus === "partial") {
        const amount = Number(paidAmount);
        if (!Number.isFinite(amount) || amount <= 0 || amount + 0.001 >= grandTotal) {
          setError("A partial payment must be more than zero and less than the total.");
          return;
        }
      }
      try {
        if (method === "bank" && payslip) body.payslipUrl = (await uploadPayslip(payslip)).url;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not attach the payslip.");
        return;
      }
    }
    if (!editingId && kind === "sale" && paymentStatus !== "pending") {
      try {
        body.payments = await Promise.all(
          legs.map(async (leg) => {
            const amount = paymentStatus === "paid" && legs.length === 1 ? grandTotal : Number(leg.amount);
            if (leg.method === "bank" && !leg.bankId) throw new Error("Choose a bank for the transfer.");
            const uploaded = leg.method === "bank" && leg.file ? await uploadPayslip(leg.file) : null;
            return {
              paymentMethod: leg.method,
              amount,
              bankId: leg.method === "bank" ? leg.bankId : null,
              payslipUrl: uploaded?.url ?? null,
            };
          }),
        );
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not attach the payslip.");
        return;
      }
    }
    mutation.mutate(body);
  }

  const productOptions = (lineKey: string) => {
    const taken = new Set(lines.filter((line) => line.key !== lineKey && line.productId).map((line) => line.productId));
    return (products.data ?? [])
      .filter((product: Product) => {
        if (taken.has(product.id)) return false;
        if (kind === "sale" && !allowNegativeSale && saleRoom(product, lineKey, warehouseId, lines) <= 0) return false;
        return true;
      })
      .map((product: Product) => ({
        id: product.id,
        title: product.name,
        subtitle:
          kind === "sale" && warehouseId
            ? tr("{qty} {unit} in stock", { qty: warehouseQty(product, warehouseId).toFixed(2), unit: tradeUnit(product, kind) })
            : `${product.code} · ${product.totalQty} ${tradeUnit(product, kind)}`,
      }));
  };

  function chooseWarehouse(id: string) {
    setWarehouseId(id);
    if (kind !== "sale" || allowNegativeSale) return;
    setLines((current) =>
      current.map((line) => {
        const product = catalog.get(line.productId);
        if (!product) return line;
        const max = saleRoom(product, line.key, id, current);
        if (max <= 0) return { ...line, productId: "" };
        const qty = Number(line.qty) || 0;
        if (qty <= max) return line;
        return { ...line, qty: String(max), ...taxPatch(product, String(max), line.price, charges, line.discount) };
      }),
    );
  }

  if (editingId && existing.isPending) return <Loading />;
  if (editingId && (existing.isError || !existing.data)) return <Message title={tr("Could not load this document")} detail={existing.error?.message} />;

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView className="flex-1" contentContainerClassName="gap-4 p-4 pb-6" keyboardShouldPersistTaps="handled">
        <Field label={tr("Date")} value={date} placeholder={tr("YYYY-MM-DD")} onChangeText={setDate} />
        <PartyField role={kind === "sale" ? "customer" : "supplier"} value={partyId} onChange={setPartyId} />
        <SelectField
          label={tr("Warehouse")}
          value={warehouseId}
          placeholder={tr("Choose a warehouse")}
          options={(warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }))}
          onChange={chooseWarehouse}
        />
        <View className="gap-1.5">
          <Text className="text-sm font-medium text-muted">{tr("Product")}</Text>
          <TextInput
            value={productQuery}
            onChangeText={setProductQuery}
            // A USB or Bluetooth scanner types the code and presses Enter, then the next one may follow.
            submitBehavior="submit"
            onSubmitEditing={enterCode}
            placeholder={tr("Scan or search by code or name")}
            placeholderTextColor="#9aa3b5"
            className="rounded-xl border border-line bg-card px-3 py-3 text-base text-ink"
          />
          {productQuery.trim()
            ? (products.data ?? [])
                .filter((product) => `${product.name} ${product.code}`.toLowerCase().includes(productQuery.trim().toLowerCase()))
                .slice(0, 6)
                .map((product) => (
                  <Pressable
                    key={product.id}
                    onPress={() => {
                      const existing = lines.find((line) => line.productId === product.id);
                      let qty = existing ? (Number(existing.qty) || 0) + 1 : 1;
                      if (kind === "sale" && !allowNegativeSale) {
                        const max = saleRoom(product, existing?.key ?? "", warehouseId, lines);
                        if (max <= 0 || qty > max) {
                          const text = tr("{name} only has {qty} in this warehouse. Quantity set to {qty}.", { name: product.name, qty: max.toFixed(2) });
                          setError(text);
                          Alert.alert(tr("Not enough stock"), text);
                          if (max <= 0) return;
                        }
                        qty = Math.min(qty, max);
                      }
                      if (existing) update(existing.key, { qty: String(qty), ...taxPatch(product, String(qty), existing.price, charges, existing.discount) });
                      else setLines((current) => [...current, withProduct(blankLine(), product, product.id, qty)]);
                      setProductQuery("");
                      setError(null);
                    }}
                    className="flex-row items-center justify-between rounded-xl bg-card px-3 py-3"
                  >
                    <Text className="flex-1 pr-2 text-base text-ink" numberOfLines={1}>
                      {product.name}
                    </Text>
                    <Text className="text-sm text-muted">{product.code}</Text>
                  </Pressable>
                ))
            : null}
        </View>
        <Text className="text-sm font-semibold text-ink">{tr("Order items")}</Text>
        {lines.length === 0 ? <Text className="text-sm text-muted">{tr("No products yet. Search or scan to add one.")}</Text> : null}
        {lines.map((line) => {
          const product = catalog.get(line.productId);
          const stock = product ? (kind === "sale" && warehouseId ? warehouseQty(product, warehouseId) : product.totalQty) : 0;
          const subtotal = linePayable(line);
          return (
            <View key={line.key} style={shadow} className="gap-3 rounded-2xl bg-card p-4">
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <Text className="text-base font-semibold text-ink" numberOfLines={2}>
                    {product?.name || line.name || tr("Product")}
                  </Text>
                  <Text className="text-sm text-muted" numberOfLines={1}>
                    {product ? `${product.code} · ${tradeUnit(product, kind) || tr("unit")}` : tr("Choose a product")}
                  </Text>
                </View>
                <Pressable accessibilityLabel={tr("Remove")} onPress={() => setLines((current) => current.filter((item) => item.key !== line.key))}>
                  <Text className="text-sm font-semibold text-bad">{tr("Remove")}</Text>
                </Pressable>
              </View>
              {!product ? (
                <SelectField
                  label={tr("Product")}
                  value={line.productId || null}
                  placeholder={kind === "sale" && !warehouseId ? tr("Choose a warehouse first") : tr("Choose a product")}
                  options={productOptions(line.key)}
                  disabled={kind === "sale" && !warehouseId}
                  onChange={(id) => chooseProduct(line.key, id)}
                />
              ) : null}
              <View className="flex-row gap-3">
                <View className="min-w-0 flex-1">
                  <Field
                    label={kind === "purchase" ? tr("Net unit cost") : tr("Net unit price")}
                    value={line.price}
                    keyboard="decimal-pad"
                    onChangeText={(price) => update(line.key, { price, ...taxPatch(product, line.qty, price, charges, line.discount) })}
                  />
                </View>
                <View className="min-w-0 flex-1 justify-center">
                  <Text className="text-sm font-medium text-muted">{tr("Current stock")}</Text>
                  <Text className="mt-2 text-base font-semibold text-ink">{stock.toFixed(2)}</Text>
                </View>
              </View>
              <View className="flex-row gap-3">
                <View className="min-w-0 flex-1">
                  <Field
                    label={tr("Qty")}
                    value={line.qty}
                    keyboard="decimal-pad"
                    onChangeText={(qty) => {
                      const max = product ? saleRoom(product, line.key, warehouseId, lines) : 0;
                      const next = kind === "sale" && !allowNegativeSale && product ? limitQty(qty, max) : qty;
                      if (kind === "sale" && !allowNegativeSale && product) tellOverStock(line.key, product.name, qty, max);
                      update(line.key, { qty: next, ...taxPatch(product, next, line.price, charges, line.discount) });
                    }}
                  />
                </View>
                {charges ? (
                  <View className="min-w-0 flex-1">
                    <Field
                      label={tr("Discount")}
                      value={line.discount}
                      keyboard="decimal-pad"
                      onChangeText={(discount) => update(line.key, { discount, ...taxPatch(product, line.qty, line.price, charges, discount) })}
                    />
                  </View>
                ) : null}
              </View>
              {charges ? (
                <View className="flex-row gap-3">
                  <View className="min-w-0 flex-1">
                    <Field
                      label={tr("Tax")}
                      value={line.tax}
                      keyboard="decimal-pad"
                      onChangeText={(tax) => update(line.key, { tax })}
                    />
                    <Text className="text-xs text-muted">{line.taxType === "inclusive" ? tr("Inclusive") : tr("Exclusive")}</Text>
                  </View>
                  <View className="min-w-0 flex-1 justify-center">
                    <Text className="text-sm font-medium text-muted">{tr("Subtotal")}</Text>
                    <Text className="mt-2 text-base font-semibold text-ink">{money(subtotal)}</Text>
                  </View>
                </View>
              ) : (
                <Text className="text-right text-base font-semibold text-ink">{money(subtotal)}</Text>
              )}
            </View>
          );
        })}
        <View className="flex-row gap-3">
          {hideScanQr ? null : (
            <Pressable
              accessibilityLabel={tr("Scan barcode")}
              onPress={() => setScanning(true)}
              className="flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 active:opacity-80"
            >
              <SymbolView name={{ ios: "barcode.viewfinder", android: "barcode_reader", web: "barcode_reader" }} tintColor="#ffffff" size={20} />
              <Text className="text-base font-semibold text-white">{tr("Scan barcode")}</Text>
            </Pressable>
          )}
          <View className="flex-1">
            <Button label={tr("Add product")} tone="plain" onPress={() => setLines((current) => [...current, blankLine()])} />
          </View>
        </View>
        {kind === "sale" ? (
          <>
            <SelectField
              label={tr("Order status")}
              value={orderStatus}
              placeholder={tr("Completed")}
              options={[
                { id: "completed", title: tr("Completed"), subtitle: tr("Stock is deducted") },
                { id: "delivered", title: tr("Delivered"), subtitle: tr("Stock is deducted") },
                { id: "pending", title: tr("Pending") },
                { id: "ordered", title: tr("Ordered") },
              ]}
              onChange={(id) => setOrderStatus(id as OrderStatus)}
            />
            {editingId ? <Text className="text-sm text-muted">{tr("Payments stay on the list.")}</Text> : null}
            {editingId ? null : <SelectField
              label={tr("Payment status")}
              value={paymentStatus}
              placeholder={tr("Paid")}
              options={[
                { id: "pending", title: tr("Pending") },
                { id: "partial", title: tr("Partial") },
                { id: "paid", title: tr("Paid") },
              ]}
              onChange={(id) => setPaymentStatus(id as PaymentStatus)}
            />}
            {!editingId && paymentStatus !== "pending"
              ? legs.map((leg, index) => (
                  <View key={leg.key} className="gap-3 rounded-2xl bg-card p-4">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-sm font-semibold text-ink">{tr("Payment {index}", { index: index + 1 })}</Text>
                      {legs.length > 1 ? (
                        <Pressable onPress={() => setLegs((current) => current.filter((item) => item.key !== leg.key))}>
                          <Text className="text-sm font-semibold text-bad">{tr("Remove")}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <SelectField
                      label={tr("Method")}
                      value={leg.method}
                      placeholder={tr("Cash")}
                      options={[
                        { id: "cash", title: tr("Cash") },
                        { id: "bank", title: tr("Transfer") },
                      ]}
                      onChange={(id) => setLegs((current) => current.map((item) => (item.key === leg.key ? { ...item, method: id as PayLeg["method"] } : item)))}
                    />
                    <Field
                      label={tr("Amount")}
                      value={paymentStatus === "paid" && legs.length === 1 ? String(grandTotal) : leg.amount}
                      keyboard="decimal-pad"
                      onChangeText={(amount) => setLegs((current) => current.map((item) => (item.key === leg.key ? { ...item, amount } : item)))}
                    />
                    {leg.method === "bank" ? (
                      <>
                        <SelectField
                          label={tr("Bank")}
                          value={leg.bankId || null}
                          placeholder={transferBanks.length ? tr("Choose a bank") : tr("Add a bank under Accounting")}
                          options={transferBanks.map((bank) => ({ id: bank.id, title: bank.name, subtitle: money(bank.balance) }))}
                          onChange={(id) => setLegs((current) => current.map((item) => (item.key === leg.key ? { ...item, bankId: id } : item)))}
                        />
                        <Button
                          label={leg.fileName || tr("Attach payslip")}
                          tone="plain"
                          onPress={() => {
                            void DocumentPicker.getDocumentAsync({ type: ["image/*", "application/pdf"], copyToCacheDirectory: true }).then((result) => {
                              if (result.canceled || !result.assets[0]) return;
                              const file = result.assets[0];
                              setLegs((current) =>
                                current.map((item) =>
                                  item.key === leg.key
                                    ? { ...item, fileName: file.name, file: { uri: file.uri, name: file.name, mimeType: file.mimeType } }
                                    : item,
                                ),
                              );
                            });
                          }}
                        />
                      </>
                    ) : null}
                  </View>
                ))
              : null}
            {!editingId && paymentStatus !== "pending" ? (
              <Button
                label={tr("Add another payment")}
                tone="plain"
                onPress={() =>
                  setLegs((current) => [
                    ...current,
                    { key: `pay-${Date.now()}`, method: "bank", amount: "", bankId: transferBanks[0]?.id ?? "", fileName: "", file: null },
                  ])
                }
              />
            ) : null}
          </>
        ) : (
          <>
            <SelectField
              label={tr("Status")}
              value={orderStatus}
              placeholder={tr("Received")}
              options={[
                { id: "received", title: tr("Received") },
                { id: "pending", title: tr("Pending") },
                { id: "ordered", title: tr("Ordered") },
              ]}
              onChange={(id) => setOrderStatus(id as OrderStatus)}
            />
            {editingId ? (
              <Text className="text-sm text-muted">{tr("Payments stay on the list.")}</Text>
            ) : (
              <>
                <SelectField
                  label={tr("Payment status")}
                  value={paymentStatus}
                  placeholder={tr("Unpaid")}
                  options={[
                    { id: "pending", title: tr("Unpaid") },
                    { id: "partial", title: tr("Partial") },
                    { id: "paid", title: tr("Paid") },
                  ]}
                  onChange={(id) => setPaymentStatus(id as PaymentStatus)}
                />
                {paymentStatus !== "pending" ? (
                  <SelectField
                    label={tr("Payment method")}
                    value={method}
                    placeholder={tr("Cash")}
                    options={[
                      { id: "cash", title: tr("Cash") },
                      { id: "bank", title: tr("Transfer") },
                    ]}
                    onChange={(id) => setMethod(id as "cash" | "bank")}
                  />
                ) : null}
                {paymentStatus === "partial" ? <Field label={tr("Amount paid")} value={paidAmount} keyboard="decimal-pad" onChangeText={setPaidAmount} /> : null}
                {paymentStatus !== "pending" && method === "bank" ? (
                  <>
                    <SelectField
                      label={tr("Bank")}
                      value={bankId}
                      placeholder={transferBanks.length ? tr("Choose a bank") : tr("Add a bank under Accounting")}
                      options={transferBanks.map((bank) => ({ id: bank.id, title: bank.name, subtitle: money(bank.balance) }))}
                      onChange={setBankId}
                    />
                    <Button
                      label={payslip?.name || tr("Attach payslip")}
                      tone="plain"
                      onPress={() => {
                        void DocumentPicker.getDocumentAsync({ type: ["image/*", "application/pdf"], copyToCacheDirectory: true }).then((result) => {
                          const file = result.canceled ? null : result.assets[0];
                          if (file) setPayslip({ uri: file.uri, name: file.name, mimeType: file.mimeType });
                        });
                      }}
                    />
                  </>
                ) : null}
              </>
            )}
          </>
        )}
        <View style={shadow} className="gap-2 rounded-2xl bg-card p-4">
          <SummaryLine label={tr("Subtotal")} value={money(total)} />
          <SummaryLine label={tr("Discount")} value={money(discountValue)} />
          <SummaryLine label={tr("Grand total")} value={money(grandTotal)} strong />
          {editingId ? null : (
            <>
              <SummaryLine label={tr("Paid")} value={money(paidNow)} />
              <SummaryLine label={tr("Due")} value={money(dueNow)} />
            </>
          )}
        </View>
        <Field label={tr("Order discount")} value={orderDiscount} keyboard="decimal-pad" onChangeText={setOrderDiscount} />
        <Field label={tr("Note")} value={notes} placeholder={tr("A few words...")} onChangeText={setNotes} />
      </ScrollView>
      <FormFooter>
        {error ? <Notice text={error} /> : null}
        <Button label={mutation.isPending ? tr("Saving...") : editingId ? tr("Save changes") : kind === "sale" ? tr("Save sale") : tr("Save purchase")} disabled={mutation.isPending} onPress={() => void submit()} />
      </FormFooter>
      <BarcodeScanner
        visible={scanning && !hideScanQr}
        title={kind === "sale" ? tr("Scan for sale") : tr("Scan for purchase")}
        formats="all"
        onScan={scanProduct}
        onClose={() => setScanning(false)}
      />
    </View>
  );

  function update(key: string, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }
}

function lineFromTrade(line: Trade["lines"][number]): Line {
  return {
    key: `${line.productId}-${Math.random()}`,
    productId: line.productId,
    name: line.productName,
    qty: String(line.qty),
    price: String(line.unitPrice),
    discount: String(line.discount ?? 0),
    tax: String(line.tax ?? 0),
    taxType: line.taxType === "inclusive" ? "inclusive" : "exclusive",
  };
}

function SummaryLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View className="flex-row items-center justify-between">
      <Text className={`text-sm ${strong ? "font-semibold text-ink" : "text-muted"}`}>{label}</Text>
      <Text className={`text-base ${strong ? "font-bold text-ink" : "font-semibold text-ink"}`}>{value}</Text>
    </View>
  );
}

function tradeUnit(product: Product | undefined, kind: "sale" | "purchase") {
  if (!product) return "";
  const unit = kind === "sale" ? product.salesUnit : product.purchaseUnit;
  return unit || product.unit || "";
}

function lineTax(qty: number, unitPrice: number, product: Product, enabled = true, discount = 0) {
  if (!enabled) return { tax: 0, taxType: "exclusive" as const };
  const gross = Math.round(Math.max(qty, 0) * Math.max(unitPrice, 0) * 100) / 100;
  const net = Math.max(gross - Math.max(discount, 0), 0);
  const taxType = product.taxType === "inclusive" ? "inclusive" : "exclusive";
  const rate = Math.max(Number(product.orderTax) || 0, 0) / 100;
  const tax = taxType === "inclusive" ? Math.round((rate === 0 ? 0 : net - net / (1 + rate)) * 100) / 100 : Math.round(net * rate * 100) / 100;
  return { tax, taxType } as const;
}

function taxPatch(product: Product | undefined, qty: string, price: string, enabled = true, discount = "0") {
  if (!product) return {};
  const amounts = lineTax(Number(qty) || 0, Number(price) || 0, product, enabled, Number(discount) || 0);
  return { tax: String(amounts.tax), taxType: amounts.taxType };
}

function linePayable(line: Line) {
  const gross = Math.round((Number(line.qty) || 0) * (Number(line.price) || 0) * 100) / 100;
  const net = Math.max(gross - Math.max(Number(line.discount) || 0, 0), 0);
  const tax = Number(line.tax) || 0;
  return line.taxType === "inclusive" ? net : Math.round((net + tax) * 100) / 100;
}
