import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { FormSheet } from "@/components/form-sheet";
import { exactSyncTime } from "@/components/header-actions";
import { confirmationLabel } from "@/components/sync-banner";
import { Button, Loading, Message, Notice, shadow } from "@/components/ui";
import { tr, trMessage } from "@/lib/i18n-text";
import { countDropped, sendAgain, useServerVersion as takeServerVersion } from "@/lib/offline/conflicts";
import { useSyncStore } from "@/lib/offline/sync-store";
import { listUnsyncedRecords, type UnsyncedRecord } from "@/lib/offline/unsynced";

/** The server found a newer version of the same detail, so keeping this one replaces it. */
const REPLACEABLE = "edit_conflict";

export default function SyncScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const { online, syncing, lastSyncedAt, lastError, pendingCount, failedCount, conflictCount, progress, signedOut, syncNow } = useSyncStore();
  const [dropping, setDropping] = useState<{ record: UnsyncedRecord; count: number } | null>(null);
  const records = useQuery({
    queryKey: ["unsynced-records", pendingCount, failedCount, conflictCount, lastSyncedAt, syncing],
    queryFn: listUnsyncedRecords,
    placeholderData: (previous) => previous,
  });
  const settle = useMutation({
    mutationFn: async (choice: { record: UnsyncedRecord; action: "mine" | "retry" | "drop" }) => {
      if (choice.action === "drop") await takeServerVersion(choice.record.id);
      else await sendAgain(choice.record.id, { keepMine: choice.action === "mine" });
      await syncNow();
    },
    onSettled: async () => {
      setDropping(null);
      await client.invalidateQueries();
    },
  });

  async function askToDrop(record: UnsyncedRecord) {
    setDropping({ record, count: await countDropped(record.id) });
  }

  const header = (
    <View className="gap-4">
      <View style={shadow} className="gap-2 rounded-3xl bg-card p-4">
        <Text className="text-lg font-bold text-ink">{!online ? tr("Offline") : syncing ? tr("Syncing") : conflictCount ? tr("Needs your decision") : tr("Connected")}</Text>
        {!online ? <Text className="text-sm text-muted">{tr("Keep working. Your changes are saved on this phone and are sent when the connection is back.")}</Text> : null}
        <Text className="text-sm text-muted">{tr("Last sync: {time}", { time: exactSyncTime(lastSyncedAt) })}</Text>
        <Text className="text-sm text-muted">
          {tr("{pending} waiting · {failed} failed · {conflicts} to decide", { pending: pendingCount, failed: failedCount, conflicts: conflictCount })}
          {progress ? ` · ${progress.done}/${progress.total}` : ""}
        </Text>
        {lastError ? <Text className="text-sm text-bad">{trMessage(lastError)}</Text> : null}
        <View className="mt-1">
          {signedOut ? (
            <Button label={tr("Sign in again")} onPress={() => router.push("/login?again=1")} />
          ) : (
            <Button label={syncing ? tr("Syncing...") : tr("Sync now")} disabled={!online || syncing} onPress={() => void syncNow()} />
          )}
        </View>
      </View>
      {settle.error ? <Notice text={settle.error.message} /> : null}
      <Text className="px-1 text-sm font-semibold text-muted">{tr("Not sent yet")}</Text>
    </View>
  );

  return (
    <View className="flex-1 bg-canvas">
      <FlatList
        data={records.data ?? []}
        keyExtractor={(record) => record.id}
        ListHeaderComponent={header}
        contentContainerClassName="gap-3 p-4 pb-12"
        renderItem={({ item }) => (
          <RecordCard
            record={item}
            busy={settle.isPending}
            onOpen={() => (item.href ? router.push(item.href as never) : undefined)}
            onKeepMine={() => settle.mutate({ record: item, action: "mine" })}
            onRetry={() => settle.mutate({ record: item, action: "retry" })}
            onDrop={() => void askToDrop(item)}
          />
        )}
        ListEmptyComponent={
          records.isPending ? (
            <Loading />
          ) : records.isError ? (
            <Message fill={false} title={tr("Could not load the changes")} detail={trMessage(records.error.message)} />
          ) : (
            <View style={shadow} className="rounded-3xl bg-card p-4">
              <Text className="text-[15px] text-muted">{tr("Everything on this phone is on the server too.")}</Text>
            </View>
          )
        }
      />
      <FormSheet visible={dropping !== null} title={tr("Use the server's version?")} onClose={() => setDropping(null)}>
        <Text className="text-[15px] leading-[22px] text-muted">
          {(dropping?.count ?? 0) > 1
            ? tr("This removes your change and {count} more that depend on it from this phone.", { count: (dropping?.count ?? 1) - 1 })
            : tr("This removes your change from this phone.")}
        </Text>
        <Button
          label={settle.isPending ? tr("Please wait...") : tr("Remove my change")}
          disabled={settle.isPending}
          onPress={() => dropping && settle.mutate({ record: dropping.record, action: "drop" })}
        />
        <Button label={tr("Cancel")} tone="plain" onPress={() => setDropping(null)} />
      </FormSheet>
    </View>
  );
}

function RecordCard({
  record,
  busy,
  onOpen,
  onKeepMine,
  onRetry,
  onDrop,
}: {
  record: UnsyncedRecord;
  busy: boolean;
  onOpen: () => void;
  onKeepMine: () => void;
  onRetry: () => void;
  onDrop: () => void;
}) {
  const held = record.status === "conflict";
  return (
    <Pressable onPress={onOpen} style={shadow} className="gap-1 rounded-2xl bg-card px-4 py-3.5">
      <Text className="text-base font-bold text-ink">{record.title}</Text>
      <Text className="text-sm text-muted">
        {tr(record.detail)} · {operationLabel(record.operationType)}
      </Text>
      <Text className={`text-sm ${held ? "font-semibold text-bad" : "text-muted"}`}>{confirmationLabel(record.status)}</Text>
      {record.lastError ? <Text className="text-xs text-bad">{trMessage(record.lastError)}</Text> : null}
      <Text className="text-xs text-muted">{exactSyncTime(record.createdAt)}</Text>
      {held ? (
        <View className="mt-2 gap-2">
          {record.code === REPLACEABLE ? (
            <Button label={tr("Keep my change")} disabled={busy} onPress={onKeepMine} />
          ) : (
            <Button label={tr("Try again")} disabled={busy} onPress={onRetry} />
          )}
          <Button label={tr("Use the server's version")} tone="plain" disabled={busy} onPress={onDrop} />
        </View>
      ) : null}
    </Pressable>
  );
}

function operationLabel(operationType: string) {
  if (operationType === "update") return tr("Edited");
  if (operationType === "delete") return tr("Deleted");
  return tr("Added");
}
