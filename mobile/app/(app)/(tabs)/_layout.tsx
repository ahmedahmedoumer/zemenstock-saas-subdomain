import { Tabs } from "expo-router";
import { AppTabBar } from "@/components/tab-bar";
import { useI18n } from "@/lib/i18n";

export default function TabLayout() {
  const { t } = useI18n();
  return (
    <Tabs tabBar={(props) => <AppTabBar {...props} />} screenOptions={{ headerShown: false, animation: "shift" }}>
      <Tabs.Screen name="index" options={{ title: t("home") }} />
      <Tabs.Screen name="products" options={{ title: t("products") }} />
      <Tabs.Screen name="sales" options={{ title: t("sales") }} />
      <Tabs.Screen name="purchases" options={{ title: t("purchases") }} />
      <Tabs.Screen name="more" options={{ title: t("more"), popToTopOnBlur: true }} />
    </Tabs>
  );
}
