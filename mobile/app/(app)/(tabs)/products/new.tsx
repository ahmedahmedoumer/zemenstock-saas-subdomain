import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { NameChoice } from "@/components/name-choice";
import { SelectField } from "@/components/select-field";
import { Button, Field, FormFooter, Notice } from "@/components/ui";
import { createProduct, getCompanySettings, getUnits } from "@/lib/api";
import { tr } from "@/lib/i18n-text";
import { queryKeys, useProducts, useWarehouses } from "@/lib/queries";

const defaultUnits = ["pcs", "box", "strip", "btl", "pk", "kg", "l"];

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
  const [unit, setUnit] = useState("pcs");
  const [purchaseUnit, setPurchaseUnit] = useState("pcs");
  const [salesUnit, setSalesUnit] = useState("pcs");
  const [discount, setDiscount] = useState("0");
  const [orderTax, setOrderTax] = useState("0");
  const [taxType, setTaxType] = useState("exclusive");
  const [cost, setCost] = useState("");
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("0");
  const [category, setCategory] = useState("General Category");
  const [brand, setBrand] = useState("General Brand");
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const categories = useMemo(() => names(["General Category", ...(products.data ?? []).map((product) => product.category)]), [products.data]);
  const brands = useMemo(() => names(["General Brand", ...(products.data ?? []).map((product) => product.brand)]), [products.data]);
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
        <Field label={tr("Name")} value={name} onChangeText={setName} />
        <Field label={tr("Code")} value={code} onChangeText={setCode} />
        <NameChoice label={tr("Product unit")} value={unit} placeholder={tr("Choose a unit")} options={units} onChange={setUnit} />
        <NameChoice label={tr("Purchase unit")} value={purchaseUnit} placeholder={tr("Choose a unit")} options={units} onChange={setPurchaseUnit} />
        <NameChoice label={tr("Sales unit")} value={salesUnit} placeholder={tr("Choose a unit")} options={units} onChange={setSalesUnit} />
        {charges ? (
          <>
            <Field label={tr("Discount %")} value={discount} onChangeText={setDiscount} keyboard="decimal-pad" />
            <Field label={tr("Order tax %")} value={orderTax} onChangeText={setOrderTax} keyboard="decimal-pad" />
            <SelectField
              label={tr("Tax type")}
              value={taxType}
              placeholder={tr("Exclusive or inclusive")}
              options={[
                { id: "exclusive", title: tr("Exclusive") },
                { id: "inclusive", title: tr("Inclusive") },
              ]}
              onChange={setTaxType}
            />
          </>
        ) : null}
        <Field label={tr("Cost")} value={cost} onChangeText={setCost} keyboard="decimal-pad" />
        <Field label={tr("Price")} value={price} onChangeText={setPrice} keyboard="decimal-pad" />
        <Field label={tr("Opening quantity")} value={qty} onChangeText={setQty} keyboard="decimal-pad" />
        <NameChoice label={tr("Category")} value={category} placeholder={tr("Choose a category")} options={categories} onChange={setCategory} />
        <NameChoice label={tr("Brand")} value={brand} placeholder={tr("Choose a brand")} options={brands} onChange={setBrand} />
        <SelectField
          label={tr("Warehouse")}
          value={warehouseId}
          placeholder={tr("Choose a warehouse")}
          options={(warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }))}
          onChange={setWarehouseId}
        />
      </ScrollView>
      <FormFooter>
        {error ? <Notice text={error} /> : null}
        <Button label={mutation.isPending ? tr("Saving...") : tr("Save product")} disabled={mutation.isPending} onPress={save} />
      </FormFooter>
    </View>
  );
}
