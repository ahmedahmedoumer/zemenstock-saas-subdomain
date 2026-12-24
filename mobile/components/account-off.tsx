import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Text, View } from "react-native";
import { Appear } from "@/components/motion";
import { Button, shadow } from "@/components/ui";
import { tr } from "@/lib/i18n-text";
import { useSyncStore } from "@/lib/offline/sync-store";
import { useLeaveStock } from "@/lib/use-leave-stock";

/** Closes the app for a person whose account the owner switched off. Unsent changes stay until they sign out. */
export function AccountOff() {
  const { leave, sheet } = useLeaveStock();
  const [checking, setChecking] = useState(false);

  async function check() {
    setChecking(true);
    await useSyncStore.getState().syncNow().catch(() => undefined);
    setChecking(false);
  }

  return (
    <View className="flex-1 items-center justify-center bg-canvas p-6">
      <Appear style={{ width: "100%", maxWidth: 420 }}>
        <View style={shadow} className="items-center rounded-3xl bg-card p-6">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-bad/10">
            <SymbolView name={{ ios: "person.crop.circle.badge.xmark", android: "person_off", web: "person_off" }} tintColor="#ef5350" size={28} />
          </View>
          <Text className="mt-4 text-center text-xl font-bold text-ink">{tr("Your account is switched off")}</Text>
          <Text className="mb-5 mt-2 text-center text-[15px] leading-[22px] text-muted">{tr("Ask the owner of the stock to turn it on, then check again.")}</Text>
          <View className="w-full gap-2.5">
            <Button label={checking ? tr("Checking…") : tr("Check again")} disabled={checking} onPress={() => void check()} />
            <Button label={tr("Sign out")} tone="plain" onPress={() => void leave()} />
          </View>
        </View>
      </Appear>
      {sheet}
    </View>
  );
}
