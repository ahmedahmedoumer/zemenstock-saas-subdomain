import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { ReactNode } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { ImageCarousel } from "@/components/image-carousel";
import { withModule } from "@/components/module-gate";
import { Appear } from "@/components/motion";
import { ProductBarcode } from "@/components/product-barcode";
import { Loading, Message, shadow } from "@/components/ui";
import { Product, imageSrc } from "@/lib/api";
import { money, prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { listBatches } from "@/lib/offline/catalog-store";
import { synchronize } from "@/lib/offline/engine";
import { useProduct } from "@/lib/queries";

function ProductDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const product = useProduct(id ?? "");
  const batches = useQuery({
    queryKey: ["product-batches", id],
    queryFn: () => listBatches(id ?? ""),
    enabled: Boolean(id),
  });

  if (product.isPending) return <Loading />;
  if (product.isError || !product.data) return <Message title={tr("Could not load this product")} detail={product.error?.message} />;

  const item = product.data;
  const images = pictures(item);
  const low = item.stockAlert != null && item.totalQty <= item.stockAlert;
  const tags = [item.category, item.brand, item.model].filter((value): value is string => Boolean(value?.trim()));

  return (
    <ScrollView
      className="flex-1 bg-canvas"
      contentContainerClassName="gap-4 p-4 pb-12"
      refreshControl={
        <RefreshControl
          refreshing={product.isRefetching}
          onRefresh={() => {
            void synchronize().then(() => product.refetch());
          }}
          tintColor="#7c5cfc"
        />
      }
    >
      <Appear>
        <View style={shadow} className="rounded-3xl bg-card">
          <ImageCarousel images={images} />
        </View>
      </Appear>

      <Appear index={1}>
        <View className="gap-1.5">
          <View className="flex-row items-start gap-2">
            <Text className="flex-1 text-2xl font-bold text-ink">{item.name}</Text>
            {item.featured ? (
              <View className="mt-1 rounded-full bg-[#fdf4e6] px-2.5 py-1">
                <Text className="text-xs font-semibold text-[#b45309]">{tr("Featured")}</Text>
              </View>
            ) : null}
          </View>
          {item.genericName ? <Text className="text-[15px] text-muted">{item.genericName}</Text> : null}
          <Text className="text-sm font-semibold text-muted">{tr("Code {code}", { code: item.code })}</Text>
          {tags.length ? (
            <View className="mt-1 flex-row flex-wrap gap-2">
              {tags.map((tag) => (
                <View key={tag} className="rounded-full bg-brand/10 px-3 py-1">
                  <Text className="text-xs font-semibold text-brand">{tag}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </Appear>

      <Appear index={2}>
        <View className="flex-row flex-wrap justify-between gap-y-3">
          <Figure label={tr("Price")} value={money(item.price)} />
          <Figure label={tr("Cost")} value={money(item.cost)} />
          <Figure label={tr("On hand")} value={`${count(item.totalQty)} ${item.unit}`} tone={low ? "bad" : "ink"} note={low ? tr("At or below the stock alert") : undefined} />
          <Figure label={tr("Stock alert")} value={item.stockAlert == null ? tr("Not set") : `${count(item.stockAlert)} ${item.unit}`} />
        </View>
      </Appear>

      <Appear index={3}>
        <Section title={tr("Details")}>
          <Row label={tr("Category")} value={item.category || "—"} />
          <Row label={tr("Brand")} value={item.brand || "—"} />
          <Row label={tr("Model")} value={item.model || "—"} />
          <Row label={tr("Product unit")} value={item.unit} />
          <Row label={tr("Purchase unit")} value={item.purchaseUnit || item.unit} />
          <Row label={tr("Sales unit")} value={item.salesUnit || item.unit} />
          <Row label={tr("Discount")} value={`${item.discount ?? 0}%`} />
          <Row label={tr("Order tax")} value={`${item.orderTax ?? 0}% · ${item.taxType === "inclusive" ? tr("Inclusive") : tr("Exclusive")}`} />
          <Row label={tr("Commission")} value={commission(item)} last />
        </Section>
      </Appear>

      {item.note?.trim() ? (
        <Appear index={4}>
          <Section title={tr("Description")}>
            <Text className="text-[15px] leading-[22px] text-ink">{item.note.trim()}</Text>
          </Section>
        </Appear>
      ) : null}

      <Appear index={5}>
        <ProductBarcode code={item.code} name={item.name} />
      </Appear>

      <Appear index={6}>
        <Section title={tr("Stock by warehouse")}>
          {item.stocks.length === 0 ? <Text className="text-sm text-muted">{tr("There are no warehouses yet.")}</Text> : null}
          {item.stocks.map((stock, position) => {
            const provisional = stock.confirmedQty != null && Math.abs((stock.qty ?? 0) - stock.confirmedQty) > 0.001;
            const value = provisional
              ? `${count(stock.qty)} ${item.unit} · provisional (server ${count(stock.confirmedQty ?? 0)})`
              : `${count(stock.qty)} ${item.unit}`;
            return <Row key={stock.warehouseId} label={stock.warehouseName} value={value} last={position === item.stocks.length - 1} />;
          })}
        </Section>
      </Appear>

      {(batches.data ?? []).length ? (
        <Appear index={7}>
          <Section title={tr("Batches and expiry")}>
            {(batches.data ?? []).map((batch, position) => (
              <Row
                key={batch.id}
                label={batch.batchNo || tr("Batch")}
                value={`${count(batch.qty)} ${item.unit}${batch.expiryDate ? ` · ${tr("expires {day}", { day: prettyDay(batch.expiryDate) })}` : ""}`}
                last={position === (batches.data ?? []).length - 1}
              />
            ))}
          </Section>
        </Appear>
      ) : null}
    </ScrollView>
  );
}

export default withModule("products", ProductDetailScreen);

/** Every picture of the product, first picture first, as addresses the app can load. */
function pictures(product: Product) {
  const stored = product.imageUrls?.length ? product.imageUrls : product.imageUrl ? [product.imageUrl] : [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const url of stored) {
    const uri = imageSrc(url);
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    list.push(uri);
  }
  return list;
}

function commission(product: Product) {
  if (!product.hasCommission || product.commissionValue == null) return tr("None");
  return product.commissionType === "percent" ? `${product.commissionValue}%` : money(product.commissionValue);
}

function count(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function Figure({ label, value, tone = "ink", note }: { label: string; value: string; tone?: "ink" | "bad"; note?: string }) {
  return (
    <View style={[shadow, { width: "48.3%" }]} className="rounded-2xl bg-card p-4">
      <Text className="text-[13px] font-semibold text-muted">{label}</Text>
      <Text className={`mt-1 text-lg font-bold ${tone === "bad" ? "text-bad" : "text-ink"}`} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {note ? <Text className="mt-0.5 text-[11px] text-bad">{note}</Text> : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={shadow} className="rounded-3xl bg-card p-4">
      <Text className="mb-2 text-lg font-bold text-ink">{title}</Text>
      {children}
    </View>
  );
}

function Row({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <View className={`flex-row items-start justify-between gap-4 py-2.5 ${last ? "" : "border-b border-line"}`}>
      <Text className="text-[15px] text-muted">{label}</Text>
      <Text className="flex-1 text-right text-[15px] font-semibold text-ink">{value}</Text>
    </View>
  );
}
