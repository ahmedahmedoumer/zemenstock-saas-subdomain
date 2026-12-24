import { Stack } from "expo-router";
import { MoreBackButton } from "@/components/more-back";
import { tr } from "@/lib/i18n-text";
import { useTheme } from "@/lib/theme";

export const unstable_settings = {
  initialRouteName: "index",
};

export default function MoreLayout() {
  const colors = useTheme((state) => state.colors);
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.card },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.canvas },
        animation: "slide_from_right",
        headerBackTitle: tr("More"),
      }}
    >
      <Stack.Screen name="index" options={{ title: tr("More"), headerShown: false }} />
      <Stack.Screen name="people" options={{ title: tr("People"), headerLeft: () => <MoreBackButton /> }} />
      <Stack.Screen name="hrm" options={{ headerShown: false }} />
      <Stack.Screen name="records/[kind]/index" options={{ title: tr("Records") }} />
      <Stack.Screen name="records/[kind]/new" options={{ title: tr("New") }} />
      <Stack.Screen name="records/[kind]/[id]" options={{ title: tr("Detail") }} />
    </Stack>
  );
}
