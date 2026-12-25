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
    <View className="flex-row items-center gap-3" style={{ overflow: "visible" }}>
      <Pressable
        accessibilityLabel={badge ? tr("Sync, {badge} waiting", { badge }) : tr("Sync")}
        onPress={() => router.push("/sync" as never)}
        style={{ overflow: "visible" }}
        className={`h-10 min-w-10 items-center justify-center rounded-2xl px-3 active:opacity-80 ${online ? "bg-brand" : "bg-amber-600"}`}
      >
        <Text className="text-xs font-bold text-white">{!online ? tr("Offline") : syncing ? tr("Syncing") : tr("Sync")}</Text>
        {badge ? (
          <CountFlag count={badge} />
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
          <CountFlag count={notices.count} />
        ) : null}
      </Pressable>
    </View>
  );
}

/** A number on the top right corner of a button. The ring keeps it apart from the button's own color. */
function CountFlag({ count }: { count: number }) {
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: -9, right: -9, zIndex: 1, elevation: 6 }}
      className="h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-canvas bg-bad px-1"
    >
      <Text className="text-[11px] font-bold leading-[14px] text-white">{count > 99 ? "99+" : count}</Text>
    </View>
  );
}

export function exactSyncTime(value: string | null) {
  return value ? dateTime(value) : tr("Not synced yet");
}
