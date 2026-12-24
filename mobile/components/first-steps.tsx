import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { shadow } from "@/components/ui";
import { getCompanySettings } from "@/lib/api";
import { tr } from "@/lib/i18n-text";
import { usePackage } from "@/lib/package";
import { useAccess, useProducts, useSales } from "@/lib/queries";

/** Leads the owner of a new stock to the first sale, then stays away. */
export function FirstSteps() {
  const router = useRouter();
  const pack = usePackage();
  const access = useAccess();
  const owner = access.data?.owner === true;
  const products = useProducts(owner);
  const sales = useSales(owner);
  const company = useQuery({ queryKey: ["company-settings"], queryFn: getCompanySettings, enabled: owner });
  if (!owner || !products.data || !sales.data || !company.data || !pack.has("sales") || sales.data.length) return null;
  const steps = [
    { label: tr("Fill in your company details"), done: Boolean(company.data.company), href: "/setup" },
    { label: tr("Add your first product"), done: products.data.length > 0, href: "/products/new" },
    { label: tr("Make your first sale"), done: false, href: "/sales/new" },
  ];
  const next = steps.findIndex((step) => !step.done);
  return (
    <View style={shadow} className="gap-1 rounded-3xl bg-card p-4">
      <Text className="mb-1 text-lg font-bold text-ink">{tr("Get started")}</Text>
      {steps.map((step, index) => (
        <Pressable
          key={step.href}
          disabled={step.done}
          onPress={() => router.push(step.href as never)}
          className="flex-row items-center gap-3 rounded-2xl py-2.5 active:opacity-70"
        >
          <View className={`h-7 w-7 items-center justify-center rounded-full ${step.done ? "bg-good" : index === next ? "bg-brand" : "bg-canvas"}`}>
            <Text className={`text-xs font-bold ${step.done || index === next ? "text-white" : "text-muted"}`}>{step.done ? "✓" : index + 1}</Text>
          </View>
          <Text className={`flex-1 text-[15px] ${step.done ? "text-muted line-through" : "font-semibold text-ink"}`}>{step.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
