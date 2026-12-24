import { Stack } from "expo-router";
import { HeaderActions } from "@/components/header-actions";
import { ModuleGate } from "@/components/module-gate";
import { useTheme } from "@/lib/theme";

export default function PurchasesLayout() {
  const colors = useTheme((state) => state.colors);
  return (
    <ModuleGate module="purchases">
      <Stack
        screenOptions={{
          headerTintColor: colors.ink,
          headerStyle: { backgroundColor: colors.card },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.canvas },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="index" options={{ title: "Purchases", headerRight: () => <HeaderActions /> }} />
        <Stack.Screen name="new" options={{ title: "New purchase" }} />
      </Stack>
    </ModuleGate>
  );
}
