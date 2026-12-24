import { Link, Stack } from "expo-router";
import { Text, View } from "react-native";
import { tr } from "@/lib/i18n-text";

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: tr("Not found") }} />
      <View className="flex-1 items-center justify-center bg-canvas px-6">
        <Text className="text-lg font-semibold text-ink">{tr("This screen does not exist.")}</Text>
        <Link href="/" className="mt-4">
          <Text className="text-base font-semibold text-brand">{tr("Back to the dashboard")}</Text>
        </Link>
      </View>
    </>
  );
}
