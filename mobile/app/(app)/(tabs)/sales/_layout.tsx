import { Stack } from "expo-router";
import { HeaderActions } from "@/components/header-actions";
import { ModuleGate } from "@/components/module-gate";
import { tr } from "@/lib/i18n-text";
import { useTheme } from "@/lib/theme";

export default function SalesLayout() {
  const colors = useTheme((state) => state.colors);
  return (
    <ModuleGate module="sales">
      <Stack
        screenOptions={{
          headerTintColor: colors.ink,
          headerStyle: { backgroundColor: colors.card },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.canvas },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="index" options={{ title: tr("Sales"), headerRight: () => <HeaderActions /> }} />
        <Stack.Screen name="new" options={{ title: tr("New sale") }} />
      </Stack>
    </ModuleGate>
  );
}
