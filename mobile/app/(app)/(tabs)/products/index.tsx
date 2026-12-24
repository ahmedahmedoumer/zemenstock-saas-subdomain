import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { ActionBar, Fab } from "@/components/fab";
import { FilterSheet, ListActions } from "@/components/filter-sheet";
import { ImportSheet, useInfinitePage } from "@/components/list-controls";
import { PressableScale } from "@/components/motion";
import { SelectField } from "@/components/select-field";
import { Field, Loading, Message, shadow } from "@/components/ui";
import { imageSrc, Product } from "@/lib/api";
import { money } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { queryKeys, useProducts } from "@/lib/queries";
import { productImport } from "@/lib/samples";
import { exportPdf } from "@/lib/table-file";
import { useQueryClient } from "@tanstack/react-query";

const empty = { code: "", productId: "", category: "", brand: "" };

function uniqueNames(values: Array<string | null | undefined>) {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))].sort((a, b) =>
    a.localeCompare(b),
  );
}

export default function ProductsScreen() {
  const products = useProducts();
  const client = useQueryClient();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [applied, setApplied] = useState(empty);
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (products.data ?? []).filter((product) => {
      if (needle && !`${product.name} ${product.code}`.toLowerCase().includes(needle)) return false;
      if (applied.code && !product.code.toLowerCase().includes(applied.code.toLowerCase())) return false;
      if (applied.productId && product.id !== applied.productId) return false;
      if (applied.category && (product.category ?? "") !== applied.category) return false;
      if (applied.brand && (product.brand ?? "") !== applied.brand) return false;
      return true;
    });
  }, [applied, products.data, query]);
  const filtered = Object.values(applied).some(Boolean);
  const pages = useInfinitePage(rows, `${query}|${applied.code}|${applied.productId}|${applied.category}|${applied.brand}`);
  const catalog = products.data ?? [];
  const productOptions = catalog.map((product) => ({ id: product.id, title: product.name, subtitle: product.code }));
  const categoryOptions = uniqueNames(catalog.map((product) => product.category)).map((name) => ({ id: name, title: name }));
  const brandOptions = uniqueNames(catalog.map((product) => product.brand)).map((name) => ({ id: name, title: name }));

  async function onExport() {
    await exportPdf(
      "Products",
      ["Name", "Generic Name", "Code", "Category", "Brand", "Price", "Unit", "Quantity"],
      rows.map((product) => [
        product.name,
        product.genericName ?? "",
        product.code,
        product.category ?? "",
        product.brand ?? "",
        product.price.toFixed(2),
        product.unit,
        product.totalQty.toFixed(2),
      ]),
    );
  }

  if (products.isPending) return <Loading />;
  if (products.isError) return <Message title={tr("Could not load products")} detail={products.error.message} />;

  return (
    <View className="flex-1 bg-canvas">
      <View className="gap-2 px-4 pt-3">
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={tr("Search name or code")}
          placeholderTextColor="#9aa3b5"
          className="rounded-xl border border-line bg-card px-3 py-3 text-base text-ink"
        />
        <ListActions onFilter={() => setOpen(true)} onImport={() => setImporting(true)} onExport={() => void onExport()} filtered={filtered} />
      </View>
      <FlatList
        style={{ flex: 1 }}
        data={pages.visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 88, flexGrow: 1 }}
        refreshing={products.isRefetching}
        onRefresh={() => void products.refetch()}
        onEndReached={() => {
          if (pages.hasMore) pages.loadMore();
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={<Message title={tr("No products yet")} fill={false} />}
        renderItem={({ item }) => <ProductRow product={item} onPress={() => router.push(`/products/${item.id}`)} />}
      />
      <ActionBar bottom={18}>
        <Fab onPress={() => router.push("/products/new")} />
      </ActionBar>
      <FilterSheet
        visible={open}
        title={tr("Filter products")}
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
        <Field label={tr("Code")} value={draft.code} onChangeText={(code) => setDraft({ ...draft, code })} />
        <SelectField
          label={tr("Product")}
          value={draft.productId || null}
          placeholder={tr("All products")}
          options={productOptions}
          onChange={(productId) => setDraft({ ...draft, productId })}
          allowClear
        />
        <SelectField
          label={tr("Category")}
          value={draft.category || null}
          placeholder={tr("All categories")}
          options={categoryOptions}
          onChange={(category) => setDraft({ ...draft, category })}
          allowClear
        />
        <SelectField
          label={tr("Brand")}
          value={draft.brand || null}
          placeholder={tr("All brands")}
          options={brandOptions}
          onChange={(brand) => setDraft({ ...draft, brand })}
          allowClear
        />
      </FilterSheet>
      <ImportSheet
        visible={importing}
        title={tr("Import products")}
        columns={productImport.columns}
        sampleName={productImport.name}
        sampleCsv={productImport.csv}
        path={productImport.path}
        onClose={() => setImporting(false)}
        onImported={() => void client.invalidateQueries({ queryKey: queryKeys.products })}
      />
    </View>
  );
}

function ProductRow({ product, onPress }: { product: Product; onPress: () => void }) {
  const uri = imageSrc(product.imageUrl);
  return (
    <View style={{ marginBottom: 12 }}>
      <PressableScale onPress={onPress} scaleTo={0.98} contentStyle={shadow} className="flex-row items-center gap-3 rounded-2xl bg-card p-3">
        {uri ? (
          <Image source={{ uri }} style={{ width: 56, height: 56, borderRadius: 12 }} transition={200} />
        ) : (
          <View className="h-14 w-14 items-center justify-center rounded-xl bg-canvas">
            <Text className="text-lg font-bold text-brand">{product.name.slice(0, 1)}</Text>
          </View>
        )}
        <View className="flex-1">
          <Text className="text-base font-semibold text-ink">{product.name}</Text>
          <Text className="text-sm text-muted">
            {product.code} · {product.totalQty} {product.unit}
          </Text>
        </View>
        <Text className="text-sm font-semibold text-ink">{money(product.price)}</Text>
      </PressableScale>
    </View>
  );
}
