import { Stack } from "expo-router";
import { tr } from "@/lib/i18n-text";
import { useTheme } from "@/lib/theme";

export default function HrmLayout() {
  const colors = useTheme((state) => state.colors);
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.card },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Stack.Screen name="index" options={{ title: tr("HRM") }} />
      <Stack.Screen name="attendance" options={{ title: tr("Attendance") }} />
      <Stack.Screen name="leave" options={{ title: tr("Leave") }} />
      <Stack.Screen name="leave-types" options={{ title: tr("Leave types") }} />
      <Stack.Screen name="holidays" options={{ title: tr("Holidays") }} />
      <Stack.Screen name="payroll" options={{ title: tr("Payroll") }} />
      <Stack.Screen name="payslips" options={{ title: tr("Payslips") }} />
    </Stack>
  );
}
