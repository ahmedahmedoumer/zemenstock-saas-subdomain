import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { exactSyncTime } from "@/components/header-actions";
import { confirmationLabel } from "@/components/sync-banner";
import { Loading, Message, shadow } from "@/components/ui";
import { listUnsyncedRecords } from "@/lib/offline/unsynced";
import { useSyncStore, wireSyncStore } from "@/lib/offline/sync-store";
import { useEffect } from "react";

export default function SyncScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const online = useSyncStore((state) => state.online);
  const syncing = useSyncStore((state) => state.syncing);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const lastError = useSyncStore((state) => state.lastError);
  const pendingCount = useSyncStore((state) => state.pendingCount);
  const failedCount = useSyncStore((state) => state.failedCount);
  const conflictCount = useSyncStore((state) => state.conflictCount);
  const progress = useSyncStore((state) => state.progress);
  const syncNow = useSyncStore((state) => state.syncNow);
  const retryFailed = useSyncStore((state) => state.retryFailed);
  const records = useQuery({
    queryKey: ["unsynced-records", pendingCount, failedCount, conflictCount, lastSyncedAt, syncing],
    queryFn: listUnsyncedRecords,
  });

  useEffect(() => {
    wireSyncStore();
  }, []);

  async function runSync() {
    if (failedCount) await retryFailed();
    else await syncNow();
    await client.invalidateQueries();
  }

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="gap-4 p-4 pb-12">
      <View style={shadow} className="gap-2 rounded-3xl bg-card p-4">
        <Text className="text-lg font-bold text-ink">{online ? (syncing ? "Synchronizing" : "Ready to sync") : "Offline"}</Text>
        <Text className="text-sm text-muted">Last sync {exactSyncTime(lastSyncedAt)}</Text>
        <Text className="text-sm text-muted">
          {pendingCount} pending · {failedCount} failed · {conflictCount} conflicts
          {progress ? ` · ${progress.done}/${progress.total}` : ""}
        </Text>
        {lastError ? <Text className="text-sm text-bad">{lastError}</Text> : null}
        <Pressable onPress={() => void runSync()} className="mt-1 items-center rounded-2xl bg-brand py-3 active:opacity-80">
          <Text className="text-sm font-bold text-white">{syncing ? "Synchronizing..." : failedCount ? "Retry failed" : "Sync now"}</Text>
        </Pressable>
      </View>

      <Text className="px-1 text-sm font-semibold text-muted">Created and not synced</Text>
      {records.isPending ? <Loading /> : null}
      {records.isError ? <Message title="Could not load unsynced transactions" detail={records.error.message} /> : null}
      {records.data?.length === 0 ? (
        <View style={shadow} className="rounded-3xl bg-card p-4">
          <Text className="text-[15px] text-muted">Every locally created transaction is synchronized.</Text>
        </View>
      ) : null}
      {(records.data ?? []).map((record) => (
        <Pressable
          key={record.id}
          onPress={() => {
            if (record.href) router.push(record.href as never);
          }}
          style={shadow}
          className="rounded-2xl bg-card px-4 py-3.5"
        >
          <View className="flex-row items-start justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text className="text-base font-bold text-ink">{record.title}</Text>
              <Text className="text-sm text-muted">
                {record.detail} · {operationLabel(record.operationType)}
              </Text>
              <Text className="mt-1 text-sm text-muted">{confirmationLabel(record.status, record.status === "synced" ? "server" : "local")}</Text>
              <Text className="mt-1 text-xs text-muted">Created {exactSyncTime(record.createdAt)}</Text>
              {record.lastError ? <Text className="mt-1 text-xs text-bad">{record.lastError}</Text> : null}
            </View>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function operationLabel(operationType: string) {
  if (operationType === "create" || operationType === "transaction") return "Created";
  if (operationType === "update") return "Updated";
  if (operationType === "delete") return "Deleted";
  return operationType;
}
