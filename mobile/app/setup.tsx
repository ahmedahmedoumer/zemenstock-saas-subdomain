import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Switch, Text, View } from "react-native";
import { AccessScreen } from "@/components/stock-access";
import { Button, Field, Notice } from "@/components/ui";
import { getCompanySettings, getPeople, getWarehouses, saveCompanySettings, updateWarehouse } from "@/lib/api";
import { tr } from "@/lib/i18n-text";
import { useTheme } from "@/lib/theme";

/** The first page of a new stock. Everything here can be left as it is and changed later in Settings. */
export default function SetupScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const colors = useTheme((state) => state.colors);
  const given = useLocalSearchParams<{ name?: string; phone?: string; email?: string }>();
  const [company, setCompany] = useState(given.name ?? "");
  const [phone, setPhone] = useState(given.phone ?? "");
  const [address, setAddress] = useState("");
  const [warehouseName, setWarehouseName] = useState("");
  const [tax, setTax] = useState(true);
  const [oversell, setOversell] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      const [settings, warehouses, customers] = await Promise.all([getCompanySettings(), getWarehouses(), getPeople("customer")]);
      const [warehouse] = warehouses;
      if (warehouse && warehouseName.trim()) await updateWarehouse(warehouse.id, { ...warehouse, name: warehouseName.trim() });
      await saveCompanySettings({
        ...settings,
        company: company.trim(),
        phone: phone.trim(),
        email: settings.email || given.email || "",
        address: address.trim(),
        taxDiscountEnabled: tax,
        allowNegativeSale: oversell,
        defaultWarehouseId: settings.defaultWarehouseId ?? warehouse?.id ?? null,
        // A new stock comes with a walk-in customer, so a first sale needs only a product.
        defaultCustomerId: settings.defaultCustomerId ?? customers[0]?.id ?? null,
      });
    },
    onSuccess: async () => {
      await client.invalidateQueries();
      router.replace("/(app)/(tabs)");
    },
  });

  return (
    <AccessScreen title={tr("Your stock is ready")} hint={tr("Check these details. They appear on your receipts and reports.")}>
      <Field label={tr("Company name")} value={company} onChangeText={setCompany} />
      <Field label={tr("Phone number")} value={phone} onChangeText={setPhone} keyboard="phone-pad" placeholder="+2519…" />
      <Field label={tr("Address")} value={address} onChangeText={setAddress} placeholder={tr("Bole, Addis Ababa")} />
      <Field label={tr("Name of your shop or warehouse")} value={warehouseName} onChangeText={setWarehouseName} placeholder={tr("Main Warehouse")} />
      <Choice label={tr("Use tax and discount")} value={tax} onChange={setTax} line={colors.line} brand={colors.brand} />
      <Choice label={tr("Allow selling more than what is in stock")} value={oversell} onChange={setOversell} line={colors.line} brand={colors.brand} />
      {save.error ? <Notice text={save.error.message} /> : null}
      <Button label={save.isPending ? tr("Saving...") : tr("Start using Zemen Stock")} disabled={save.isPending || !company.trim()} onPress={() => save.mutate()} />
      <Button label={tr("Do this later")} tone="plain" onPress={() => router.replace("/(app)/(tabs)")} />
    </AccessScreen>
  );
}

function Choice({ label, value, onChange, line, brand }: { label: string; value: boolean; onChange: (value: boolean) => void; line: string; brand: string }) {
  return (
    <View className="flex-row items-center justify-between gap-3 rounded-xl border border-line bg-card px-3 py-3">
      <Text className="min-w-0 flex-1 text-sm font-semibold text-ink">{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ false: line, true: brand }} thumbColor="#ffffff" />
    </View>
  );
}
