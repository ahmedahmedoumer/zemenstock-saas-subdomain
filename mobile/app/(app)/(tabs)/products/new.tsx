import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { NameChoice } from "@/components/name-choice";
import { SelectField } from "@/components/select-field";
import { Button, Field, FormFooter, Notice } from "@/components/ui";
import { createProduct, getCompanySettings, getUnits } from "@/lib/api";
import { queryKeys, useProducts, useWarehouses } from "@/lib/queries";

const defaultUnits = ["pc", "box", "strip", "btl", "pk", "kg", "l"];

function names(values: Array<string | null | undefined>) {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
}

export default function NewProductScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const warehouses = useWarehouses();
  const products = useProducts();
  const unitCatalog = useQuery({ queryKey: ["units"], queryFn: getUnits });
  const company = useQuery({ queryKey: ["company-settings"], queryFn: getCompanySettings });
  const charges = company.data?.taxDiscountEnabled !== false;
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [unit, setUnit] = useState("pc");
  const [purchaseUnit, setPurchaseUnit] = useState("pc");
  const [salesUnit, setSalesUnit] = useState("pc");
  const [discount, setDiscount] = useState("0");
  const [orderTax, setOrderTax] = useState("0");
  const [taxType, setTaxType] = useState("exclusive");
  const [cost, setCost] = useState("");
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("0");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const categories = useMemo(() => names((products.data ?? []).map((product) => product.category)), [products.data]);
  const brands = useMemo(() => names((products.data ?? []).map((product) => product.brand)), [products.data]);
  useEffect(() => {
    if (company.data?.defaultWarehouseId) setWarehouseId((current) => current || company.data?.defaultWarehouseId || null);
  }, [company.data]);

  const units = useMemo(
    () => names([...(unitCatalog.data ?? []).map((unit) => unit.shortName), ...defaultUnits, ...(products.data ?? []).map((product) => product.unit)]),
    [products.data, unitCatalog.data],
  );

  const mutation = useMutation({
    mutationFn: createProduct,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.products });
      router.back();
    },
    onError: (cause: Error) => setError(cause.message),
  });

  function save() {
    if (!name.trim() || !code.trim() || !unit.trim() || !warehouseId) {
      setError("Name, code, unit, and warehouse are required.");
      return;
    }
    mutation.mutate({
      name: name.trim(),
      code: code.trim(),
      unit: unit.trim(),
      purchaseUnit: purchaseUnit.trim() || unit.trim(),
      salesUnit: salesUnit.trim() || unit.trim(),
      discount: charges ? discount || "0" : "0",
      orderTax: charges ? orderTax || "0" : "0",
      taxType: charges ? taxType : "exclusive",
      cost: cost || "0",
      price: price || "0",
      warehouseId,
      initialQty: qty || "0",
      category: category.trim(),
      brand: brand.trim(),
    });
  }

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView className="flex-1" contentContainerClassName="gap-4 p-4 pb-6" keyboardShouldPersistTaps="handled">
        <Field label="Name" value={name} onChangeText={setName} />
        <Field label="Code" value={code} onChangeText={setCode} />
        <NameChoice label="Product unit" value={unit} placeholder="Choose a unit" options={units} onChange={setUnit} />
        <NameChoice label="Purchase unit" value={purchaseUnit} placeholder="Choose a unit" options={units} onChange={setPurchaseUnit} />
        <NameChoice label="Sales unit" value={salesUnit} placeholder="Choose a unit" options={units} onChange={setSalesUnit} />
        {charges ? (
          <>
            <Field label="Discount %" value={discount} onChangeText={setDiscount} keyboard="decimal-pad" />
            <Field label="Order tax %" value={orderTax} onChangeText={setOrderTax} keyboard="decimal-pad" />
            <SelectField
              label="Tax type"
              value={taxType}
              placeholder="Exclusive or inclusive"
              options={[
                { id: "exclusive", title: "Exclusive" },
                { id: "inclusive", title: "Inclusive" },
              ]}
              onChange={setTaxType}
            />
          </>
        ) : null}
        <Field label="Cost" value={cost} onChangeText={setCost} keyboard="decimal-pad" />
        <Field label="Price" value={price} onChangeText={setPrice} keyboard="decimal-pad" />
        <Field label="Opening quantity" value={qty} onChangeText={setQty} keyboard="decimal-pad" />
        <NameChoice label="Category" value={category} placeholder="Choose a category" options={categories} onChange={setCategory} />
        <NameChoice label="Brand" value={brand} placeholder="Choose a brand" options={brands} onChange={setBrand} />
        <SelectField
          label="Warehouse"
          value={warehouseId}
          placeholder="Choose a warehouse"
          options={(warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }))}
          onChange={setWarehouseId}
        />
      </ScrollView>
      <FormFooter>
        {error ? <Notice text={error} /> : null}
        <Button label={mutation.isPending ? "Saving..." : "Save product"} disabled={mutation.isPending} onPress={save} />
      </FormFooter>
    </View>
  );
}
