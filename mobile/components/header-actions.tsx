import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, Text, View } from "react-native";
import { useAppNotifications } from "@/components/app-notifications";
import { shadow } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { useSyncStore, wireSyncStore } from "@/lib/offline/sync-store";
import { useEffect } from "react";

export function HeaderActions({ tone = "card" }: { tone?: "card" | "header" }) {
  const router = useRouter();
  const notices = useAppNotifications();
  const pendingCount = useSyncStore((state) => state.pendingCount);
  const failedCount = useSyncStore((state) => state.failedCount);
  const conflictCount = useSyncStore((state) => state.conflictCount);
  const syncing = useSyncStore((state) => state.syncing);
  const online = useSyncStore((state) => state.online);
  const badge = pendingCount + failedCount + conflictCount;
  const onHeader = tone === "header";

  useEffect(() => {
    wireSyncStore();
  }, []);

  return (
    <View className="flex-row items-center gap-2" style={{ overflow: "visible" }}>
      <Pressable
        accessibilityLabel={badge ? tr("Sync, {badge} waiting", { badge }) : tr("Sync")}
        onPress={() => router.push("/sync" as never)}
        style={{ overflow: "visible" }}
        className={`h-10 min-w-10 items-center justify-center rounded-2xl px-3 active:opacity-80 ${online ? "bg-brand" : "bg-amber-600"}`}
      >
        <Text className="text-xs font-bold text-white">{!online ? tr("Offline") : syncing ? tr("Syncing") : tr("Sync")}</Text>
        {badge ? (
          <View className="absolute -bottom-2 min-w-5 items-center rounded-full bg-bad px-1.5 py-0.5">
            <Text className="text-[10px] font-bold text-white">{badge}</Text>
          </View>
        ) : null}
      </Pressable>
      <Pressable
        accessibilityLabel={tr("Notifications")}
        onPress={notices.open}
        style={onHeader ? undefined : shadow}
        className={`h-10 w-10 items-center justify-center rounded-2xl active:opacity-80 ${onHeader ? "bg-white/15" : "bg-card"}`}
      >
        <SymbolView
          name={{ ios: "bell", android: "notifications", web: "notifications" }}
          tintColor={onHeader ? "#ffffff" : "#243041"}
          size={20}
        />
        {notices.count ? (
          <View className="absolute -right-1 -top-1 min-w-5 items-center rounded-full bg-bad px-1">
            <Text className="text-[10px] font-bold text-white">{notices.count}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

export function exactSyncTime(value: string | null) {
  return value ? dateTime(value) : tr("Not synced yet");
}
