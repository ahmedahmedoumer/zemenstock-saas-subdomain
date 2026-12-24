import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSyncStore, wireSyncStore } from "@/lib/offline/sync-store";

export function SyncEffects() {
  const client = useQueryClient();
  const syncing = useSyncStore((state) => state.syncing);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);

  useEffect(() => {
    wireSyncStore();
  }, []);

  useEffect(() => {
    if (!syncing) void client.invalidateQueries();
  }, [client, lastSyncedAt, syncing]);

  return null;
}

export function confirmationLabel(syncStatus?: string | null, confirmation?: string | null) {
  if (confirmation === "server" && syncStatus === "synced") return "Synchronized successfully";
  if (syncStatus === "conflict") return "Conflict requiring attention";
  if (syncStatus === "failed") return "Failed synchronization";
  if (syncStatus === "syncing") return "Synchronizing";
  if (syncStatus === "pending" || confirmation === "local") return "Saved locally · waiting for synchronization";
  return "Saved locally";
}
