import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { DateField } from "@/components/date-field";
import { PartyField } from "@/components/party-field";
import { SelectField } from "@/components/select-field";
import { Button, Field, FormFooter, Notice } from "@/components/ui";
import {
  createAdjustment,
  createPurchaseReturn,
  createQuotation,
  createSaleReturn,
  createTransfer,
  getCompanySettings,
  getPurchaseReturnSource,
  getSaleReturnSource,
} from "@/lib/api";
import { day } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { queryKeys, usePeople, useProducts, usePurchases, useSales, useWarehouses } from "@/lib/queries";
import { warehouseQty } from "@/lib/stock";

type DraftLine = { key: string; productId: string; qty: string; price: string; discount: string; tax: string };

type ReturnDraftLine = {
  productId: string;
  productName: string;
  productCode: string;
  soldQty: number;
  availableQty: number;
  unitPrice: number;
  qty: string;
};

const several = new Set(["adjustments", "quotations", "transfers"]);

function blankLine(): DraftLine {
  return { key: `${Date.now()}-${Math.random()}`, productId: "", qty: "1", price: "", discount: "0", tax: "0" };
}

export function RecordCreate({ kind, onDone }: { kind: string; onDone: () => void }) {
  const client = useQueryClient();
  const params = useLocalSearchParams<{ source?: string }>();
  const sourceFromQuery = Array.isArray(params.source) ? params.source[0] : params.source;
  const warehouses = useWarehouses();
  const products = useProducts();
  const users = usePeople("user");
  const company = useQuery({ queryKey: ["company-settings"], queryFn: getCompanySettings });
  const charges = company.data?.taxDiscountEnabled !== false;
  const sales = useSales(kind === "sale-returns");
  const purchases = usePurchases(kind === "purchase-returns");
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [fromWarehouseId, setFromWarehouseId] = useState<string | null>(null);
  const [toWarehouseId, setToWarehouseId] = useState<string | null>(null);
  const [partyId, setPartyId] = useState<string | null>(null);
  const [receiverId, setReceiverId] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(sourceFromQuery ?? null);
  const [lines, setLines] = useState<DraftLine[]>([blankLine()]);
  const [returnLines, setReturnLines] = useState<ReturnDraftLine[]>([]);
  const [recordDate, setRecordDate] = useState(day(new Date()));
  const [notes, setNotes] = useState("");
  const [orderTax, setOrderTax] = useState("0");
  const [discount, setDiscount] = useState("0");
  const [shipping, setShipping] = useState("0");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setWarehouseId(company.data?.defaultWarehouseId ?? null);
    setFromWarehouseId(company.data?.defaultWarehouseId ?? null);
    setToWarehouseId(null);
    setPartyId(kind === "quotations" ? company.data?.defaultCustomerId ?? null : null);
    setReceiverId(null);
    setSourceId(sourceFromQuery ?? null);
    setLines([blankLine()]);
    setReturnLines([]);
    setRecordDate(day(new Date()));
    setNotes("");
    setOrderTax("0");
    setDiscount("0");
    setShipping("0");
    setError(null);
  }, [company.data, kind, sourceFromQuery]);

  const returnSource = useQuery({
    queryKey: ["return-source", kind, sourceId],
    queryFn: () =>
      kind === "sale-returns" ? getSaleReturnSource(sourceId!) : getPurchaseReturnSource(sourceId!),
    enabled: Boolean(sourceId) && (kind === "sale-returns" || kind === "purchase-returns"),
  });

  useEffect(() => {
    if (!returnSource.data) {
      setReturnLines([]);
      return;
    }
    setReturnLines(
      returnSource.data.lines.map((line) => ({
        productId: line.productId,
        productName: line.productName,
        productCode: line.productCode,
        soldQty: line.soldQty,
        availableQty: line.availableQty,
        unitPrice: line.unitPrice,
        qty: "0",
      })),
    );
  }, [returnSource.data]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (kind === "adjustments") {
        if (!warehouseId) throw new Error("Choose a warehouse.");
        const parsed = filled(lines);
        if (!parsed.length) throw new Error("Add at least one product.");
        return createAdjustment({
          warehouseId,
          date: recordDate,
          notes: notes.trim() || null,
          lines: parsed.map((line) => ({ productId: line.productId, actualQty: Number(line.qty) })),
        });
      }
      if (kind === "quotations") {
        if (!partyId || !warehouseId) throw new Error("Choose a customer and a warehouse.");
        const parsed = filled(lines);
        if (!parsed.length) throw new Error("Add at least one product.");
        for (const line of parsed) {
          const count = Number(line.qty);
          const amount = Number(line.price);
          if (!Number.isFinite(count) || count <= 0 || !Number.isFinite(amount) || amount < 0) {
            throw new Error("Each product needs a quantity and a price.");
          }
        }
        return createQuotation({
          partyId,
          warehouseId,
          notes: notes.trim() || null,
          validUntil: recordDate,
          lines: parsed.map((line) => ({ productId: line.productId, qty: Number(line.qty), unitPrice: Number(line.price), discount: 0 })),
        });
      }
      if (kind === "transfers") {
        if (!fromWarehouseId || !toWarehouseId || !receiverId) throw new Error("Choose both warehouses and a receiver.");
        const parsed = filled(lines);
        if (!parsed.length) throw new Error("Add at least one product.");
        const claimed = new Map<string, number>();
        for (const line of parsed) {
          const product = products.data?.find((item) => item.id === line.productId);
          const count = Number(line.qty);
          const available = product ? warehouseQty(product, fromWarehouseId) : 0;
          const next = (claimed.get(line.productId) ?? 0) + count;
          if (!product || available <= 0) throw new Error("Choose a product with stock in the source warehouse.");
          if (!Number.isFinite(count) || count <= 0) throw new Error("Enter a quantity greater than zero.");
          if (next > available + 0.0001) throw new Error(`${product.name} only has ${available.toFixed(2)} in the source warehouse.`);
          claimed.set(line.productId, next);
        }
        return createTransfer({
          fromWarehouseId,
          toWarehouseId,
          receiverId,
          date: recordDate,
          notes: notes.trim() || null,
          orderTax: charges ? Number(orderTax) || 0 : 0,
          discount: charges ? Number(discount) || 0 : 0,
          shipping: Number(shipping) || 0,
          lines: parsed.map((line) => ({
            productId: line.productId,
            qty: Number(line.qty),
            unitCost: Number(line.price) || 0,
            discount: charges ? Number(line.discount) || 0 : 0,
            tax: charges ? Number(line.tax) || 0 : 0,
          })),
        });
      }
      if (!sourceId) throw new Error(kind === "sale-returns" ? "Choose a sale." : "Choose a purchase.");
      const chosen = returnLines
        .map((line) => ({ productId: line.productId, qty: Number(line.qty), availableQty: line.availableQty, name: line.productName }))
        .filter((line) => Number.isFinite(line.qty) && line.qty > 0);
      if (!chosen.length) throw new Error("Set a return quantity on at least one product.");
      const over = chosen.find((line) => line.qty - line.availableQty > 0.001);
      if (over) throw new Error(`${over.name} cannot be returned above ${over.availableQty.toFixed(2)}.`);
      const body = {
        sourceId,
        notes: notes.trim() || null,
        lines: chosen.map((line) => ({ productId: line.productId, qty: line.qty })),
      };
      return kind === "sale-returns" ? createSaleReturn(body) : createPurchaseReturn(body);
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["records", kind] });
      await client.invalidateQueries({ queryKey: queryKeys.products });
      await client.invalidateQueries({ queryKey: queryKeys.sales });
      await client.invalidateQueries({ queryKey: queryKeys.purchases });
      await client.invalidateQueries({ queryKey: ["dashboard"] });
      onDone();
    },
    onError: (cause: Error) => setError(cause.message),
  });

  const warehouseOptions = (warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }));
  const sourceTrades = kind === "sale-returns" ? sales.data ?? [] : purchases.data ?? [];
  const returnTotal = Math.round(
    returnLines.reduce((sum, line) => {
      const qty = Number(line.qty);
      if (!Number.isFinite(qty) || qty <= 0) return sum;
      return sum + Math.min(qty, line.availableQty) * line.unitPrice;
    }, 0) * 100,
  ) / 100;
  const receivers = (users.data ?? []).filter((person) => {
    if (!toWarehouseId) return true;
    if (person.allWarehouses) return true;
    return (person.warehouseIds ?? []).includes(toWarehouseId);
  });
  const stockWarehouse = kind === "transfers" ? fromWarehouseId : warehouseId;

  function productChoices(lineKey: string) {
    const taken = new Set(lines.filter((line) => line.key !== lineKey && line.productId).map((line) => line.productId));
    return (products.data ?? [])
      .filter((product) => {
        if (taken.has(product.id)) return false;
        if (kind === "transfers" && warehouseQty(product, fromWarehouseId) <= 0) return false;
        return true;
      })
      .map((product) => ({
        id: product.id,
        title: product.name,
        subtitle: kind === "transfers" && fromWarehouseId ? tr("{qty} in stock", { qty: warehouseQty(product, fromWarehouseId).toFixed(2) }) : product.code,
      }));
  }

  function chooseFromWarehouse(id: string) {
    setFromWarehouseId(id);
    setLines((current) =>
      current.map((line) => {
        const product = products.data?.find((item) => item.id === line.productId);
        if (!product || warehouseQty(product, id) <= 0) return { ...line, productId: "" };
        return line;
      }),
    );
  }

  function chooseProduct(key: string, id: string) {
    const product = products.data?.find((item) => item.id === id);
    setLines((current) =>
      current.map((line) => {
        if (line.key !== key) return line;
        const qty = Number(line.qty) || 1;
        const cost = product?.cost ?? (Number(line.price) || 0);
        const amounts = product ? transferAmounts(product, qty, cost) : { discount: 0, tax: 0 };
        return {
          ...line,
          productId: id,
          price: product ? String(kind === "transfers" ? product.cost : product.price) : line.price,
          discount: String(amounts.discount),
          tax: String(amounts.tax),
        };
      }),
    );
  }

  const fields = (
    <>
      {kind === "adjustments" ? <DateField label={tr("Date")} value={recordDate} onChange={setRecordDate} /> : null}
      {kind === "adjustments" || kind === "quotations" ? (
        <SelectField
          label={tr("Warehouse")}
          value={warehouseId}
          placeholder={tr("Choose a warehouse")}
          options={warehouseOptions}
          onChange={setWarehouseId}
        />
      ) : null}
      {kind === "quotations" ? (
        <>
          <PartyField role="customer" value={partyId} onChange={setPartyId} />
          <DateField label={tr("Date")} value={recordDate} onChange={setRecordDate} />
        </>
      ) : null}
      {kind === "transfers" ? (
        <>
          <DateField label={tr("Date")} value={recordDate} onChange={setRecordDate} />
          <SelectField label={tr("From warehouse")} value={fromWarehouseId} placeholder={tr("Choose a warehouse")} options={warehouseOptions} onChange={chooseFromWarehouse} />
          <SelectField label={tr("To warehouse")} value={toWarehouseId} placeholder={tr("Choose a warehouse")} options={warehouseOptions} onChange={setToWarehouseId} />
          <SelectField
            label={tr("Receiver")}
            value={receiverId}
            placeholder={tr("Choose a user at the destination")}
            options={receivers.map((person) => ({ id: person.id, title: person.name }))}
            onChange={setReceiverId}
          />
        </>
      ) : null}
      {kind === "sale-returns" || kind === "purchase-returns" ? (
        <>
          <SelectField
            label={kind === "sale-returns" ? tr("Sale") : tr("Purchase")}
            value={sourceId}
            placeholder={kind === "sale-returns" ? tr("Choose a sale") : tr("Choose a purchase")}
            options={sourceTrades.map((trade) => ({
              id: trade.id,
              title: trade.reference,
              subtitle: `${trade.partyName}${trade.returned ? ` · ${tr("Returned")}` : ""}`,
            }))}
            onChange={(id) => setSourceId(id)}
          />
          {returnSource.data ? (
            <View className="rounded-2xl bg-card px-4 py-3">
              <Text className="text-sm font-semibold text-ink">{tr("Warehouse")}</Text>
              <Text className="mt-1 text-base text-ink">{returnSource.data.warehouseName}</Text>
              <Text className="mt-1 text-xs text-muted">{tr("Locked to {reference}. Products start at 0 — raise only what you return.", { reference: returnSource.data.reference })}</Text>
            </View>
          ) : null}
          {returnSource.isFetching ? <Text className="text-sm text-muted">{tr("Loading products…")}</Text> : null}
          {returnLines.map((line) => {
            const qty = Number(line.qty);
            const lineTotal =
              Number.isFinite(qty) && qty > 0 ? Math.round(Math.min(qty, line.availableQty) * line.unitPrice * 100) / 100 : 0;
            return (
              <View key={line.productId} className="gap-2 rounded-2xl bg-card p-4">
                <Text className="text-base font-semibold text-ink">{line.productName}</Text>
                <Text className="text-sm text-muted">
                  {tr(kind === "sale-returns" ? "Sold {qty} · Can return {available} · {price}" : "Purchased {qty} · Can return {available} · {price}", {
                    qty: line.soldQty.toFixed(2),
                    available: line.availableQty.toFixed(2),
                    price: line.unitPrice.toFixed(2),
                  })}
                </Text>
                <Text className="text-sm font-medium text-muted">{tr("Return qty")}</Text>
                <View className="flex-row items-center gap-2">
                  <Pressable
                    disabled={!(Number(line.qty) > 0)}
                    onPress={() =>
                      setReturnLines((current) =>
                        current.map((item) =>
                          item.productId === line.productId
                            ? { ...item, qty: String(Math.max(0, Math.round((Number(item.qty) - 1) * 100) / 100)) }
                            : item,
                        ),
                      )
                    }
                    className="h-11 w-11 items-center justify-center rounded-xl bg-brand disabled:opacity-40"
                  >
                    <Text className="text-xl font-bold text-white">−</Text>
                  </Pressable>
                  <TextInput
                    value={line.qty}
                    keyboardType="decimal-pad"
                    onChangeText={(value) => {
                      const next = Number(value);
                      const capped =
                        Number.isFinite(next) && next > line.availableQty ? String(line.availableQty) : value;
                      setReturnLines((current) =>
                        current.map((item) => (item.productId === line.productId ? { ...item, qty: capped } : item)),
                      );
                    }}
                    className="h-11 flex-1 rounded-xl border border-line bg-card px-3 text-center text-base text-ink"
                  />
                  <Pressable
                    disabled={Number(line.qty) >= line.availableQty}
                    onPress={() =>
                      setReturnLines((current) =>
                        current.map((item) => {
                          if (item.productId !== line.productId) return item;
                          const next = Math.min(item.availableQty, Math.round((Number(item.qty) + 1) * 100) / 100);
                          return { ...item, qty: String(next) };
                        }),
                      )
                    }
                    className="h-11 w-11 items-center justify-center rounded-xl bg-brand disabled:opacity-40"
                  >
                    <Text className="text-xl font-bold text-white">+</Text>
                  </Pressable>
                </View>
                {lineTotal > 0 ? <Text className="text-sm font-semibold text-ink">{tr("Line total {amount}", { amount: lineTotal.toFixed(2) })}</Text> : null}
              </View>
            );
          })}
          {sourceId && returnLines.length > 0 ? (
            <Text className="text-base font-semibold text-ink">{tr("Return total {amount}", { amount: returnTotal.toFixed(2) })}</Text>
          ) : null}
        </>
      ) : null}
      {several.has(kind)
        ? lines.map((line, index) => {
            const product = products.data?.find((item) => item.id === line.productId);
            const available = product ? warehouseQty(product, stockWarehouse) : 0;
            const needsWarehouse = (kind === "transfers" && !fromWarehouseId) || (kind === "adjustments" && !warehouseId);
            const over = kind === "transfers" && Boolean(line.productId) && Number(line.qty) > available + 0.0001;
            return (
              <View key={line.key} className="gap-3 rounded-2xl bg-card p-4">
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm font-semibold text-ink">{tr("Product {index}", { index: index + 1 })}</Text>
                  {lines.length > 1 ? (
                    <Pressable onPress={() => setLines((current) => current.filter((item) => item.key !== line.key))}>
                      <Text className="text-sm font-semibold text-bad">{tr("Remove")}</Text>
                    </Pressable>
                  ) : null}
                </View>
                <SelectField
                  label={tr("Product")}
                  value={line.productId || null}
                  placeholder={needsWarehouse ? tr("Choose a warehouse first") : kind === "transfers" && productChoices(line.key).length === 0 ? tr("No stock in this warehouse") : tr("Choose a product")}
                  options={needsWarehouse ? [] : productChoices(line.key)}
                  disabled={needsWarehouse}
                  onChange={(id) => chooseProduct(line.key, id)}
                />
                {kind === "adjustments" && product && warehouseId ? <Text className="text-sm text-muted">{tr("Current stock {qty}. Enter the quantity you counted.", { qty: available.toFixed(2) })}</Text> : null}
                {kind === "transfers" && product && fromWarehouseId ? (
                  <Text className={`text-sm ${over ? "text-bad" : "text-muted"}`}>{tr("{qty} available in the source warehouse.", { qty: available.toFixed(2) })}</Text>
                ) : null}
                <Field
                  label={kind === "adjustments" ? tr("Counted quantity") : tr("Quantity")}
                  value={line.qty}
                  keyboard="decimal-pad"
                  onChangeText={(value) =>
                    setLines((current) =>
                      current.map((item) => {
                        if (item.key !== line.key) return item;
                        if (kind !== "transfers" || !product) return { ...item, qty: value };
                        const amounts = transferAmounts(product, Number(value) || 0, Number(item.price) || product.cost, charges);
                        return { ...item, qty: value, discount: String(amounts.discount), tax: String(amounts.tax) };
                      }),
                    )
                  }
                />
                {kind === "transfers" ? (
                  <>
                    <Field
                      label={tr("Net unit cost")}
                      value={line.price}
                      keyboard="decimal-pad"
                      onChangeText={(value) =>
                        setLines((current) =>
                          current.map((item) => {
                            if (item.key !== line.key) return item;
                            const amounts = product ? transferAmounts(product, Number(item.qty) || 0, Number(value) || 0, charges) : { discount: 0, tax: 0 };
                            return { ...item, price: value, discount: String(amounts.discount), tax: String(amounts.tax) };
                          }),
                        )
                      }
                    />
                    {charges ? (
                      <>
                        <Field
                          label={tr("Discount")}
                          value={line.discount}
                          keyboard="decimal-pad"
                          onChangeText={(value) => setLines((current) => current.map((item) => (item.key === line.key ? { ...item, discount: value } : item)))}
                        />
                        <Field
                          label={tr("Tax")}
                          value={line.tax}
                          keyboard="decimal-pad"
                          onChangeText={(value) => setLines((current) => current.map((item) => (item.key === line.key ? { ...item, tax: value } : item)))}
                        />
                      </>
                    ) : null}
                  </>
                ) : null}
                {kind === "quotations" ? (
                  <Field
                    label={tr("Price")}
                    value={line.price}
                    keyboard="decimal-pad"
                    onChangeText={(value) => setLines((current) => current.map((item) => (item.key === line.key ? { ...item, price: value } : item)))}
                  />
                ) : null}
              </View>
            );
          })
        : null}
      {several.has(kind) ? <Button label={tr("Add product")} tone="plain" onPress={() => setLines((current) => [...current, blankLine()])} /> : null}
      {kind === "transfers" ? (
        <>
          {charges ? <Field label={tr("Order tax %")} value={orderTax} onChangeText={setOrderTax} keyboard="decimal-pad" /> : null}
          {charges ? <Field label={tr("Discount")} value={discount} onChangeText={setDiscount} keyboard="decimal-pad" /> : null}
          <Field label={tr("Shipping")} value={shipping} onChangeText={setShipping} keyboard="decimal-pad" />
        </>
      ) : null}
      <Field label={tr("Notes")} value={notes} onChangeText={setNotes} placeholder={tr("A few words ...")} />
    </>
  );

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView className="flex-1" contentContainerClassName="gap-3 p-4" keyboardShouldPersistTaps="handled">
        {fields}
      </ScrollView>
      <FormFooter>
        {error ? <Notice text={error} /> : null}
        <Button label={mutation.isPending ? tr("Saving...") : tr("Save")} disabled={mutation.isPending} onPress={() => mutation.mutate()} />
      </FormFooter>
    </View>
  );
}

function transferAmounts(product: { cost: number; discount?: number; orderTax?: number; taxType?: "inclusive" | "exclusive" }, qty: number, unitCost: number, enabled = true) {
  if (!enabled) return { discount: 0, tax: 0 };
  const gross = Math.round(Math.max(unitCost, 0) * Math.max(qty, 0) * 100) / 100;
  const discount = Math.round(gross * (Number(product.discount || 0) / 100) * 100) / 100;
  const net = Math.round((gross - discount) * 100) / 100;
  const rate = Number(product.orderTax || 0) / 100;
  const tax =
    product.taxType === "inclusive"
      ? Math.round((rate === 0 ? 0 : net - net / (1 + rate)) * 100) / 100
      : Math.round(net * rate * 100) / 100;
  return { discount, tax };
}

function filled(lines: DraftLine[]) {
  const parsed = lines.filter((line) => line.productId);
  for (const line of parsed) {
    const count = Number(line.qty);
    if (!Number.isFinite(count) || count < 0) throw new Error("Enter a quantity for each product.");
  }
  return parsed;
}
