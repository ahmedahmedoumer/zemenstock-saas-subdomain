import { Stack } from "expo-router";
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
      <Stack.Screen name="index" options={{ title: "HRM" }} />
      <Stack.Screen name="attendance" options={{ title: "Attendance" }} />
      <Stack.Screen name="leave" options={{ title: "Leave" }} />
      <Stack.Screen name="leave-types" options={{ title: "Leave types" }} />
      <Stack.Screen name="holidays" options={{ title: "Holidays" }} />
      <Stack.Screen name="payroll" options={{ title: "Payroll" }} />
      <Stack.Screen name="payslips" options={{ title: "Payslips" }} />
    </Stack>
  );
}
