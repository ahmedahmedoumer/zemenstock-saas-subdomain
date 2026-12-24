import { Stack } from "expo-router";
import { MoreBackButton } from "@/components/more-back";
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
        headerBackTitle: "More",
      }}
    >
      <Stack.Screen name="index" options={{ title: "More", headerShown: false }} />
      <Stack.Screen name="people" options={{ title: "People", headerLeft: () => <MoreBackButton /> }} />
      <Stack.Screen name="hrm" options={{ headerShown: false }} />
      <Stack.Screen name="records/[kind]/index" options={{ title: "Records" }} />
      <Stack.Screen name="records/[kind]/new" options={{ title: "New" }} />
      <Stack.Screen name="records/[kind]/[id]" options={{ title: "Detail" }} />
    </Stack>
  );
}
