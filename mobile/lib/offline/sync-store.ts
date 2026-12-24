import { create } from "zustand";
import { onWriteQueued } from "@/lib/offline/bus";
import { isOnline, onConnectivity } from "@/lib/offline/connectivity";
import { onSyncChange, readSyncSnapshot, synchronize } from "@/lib/offline/engine";
import { retryFailedOperations } from "@/lib/offline/queue";
import type { SyncSnapshot } from "@/lib/offline/types";

type SyncState = SyncSnapshot & {
  refresh: () => Promise<void>;
  syncNow: () => Promise<void>;
  retryFailed: () => Promise<void>;
};

const empty: SyncSnapshot = {
  online: true,
  syncing: false,
  lastSyncedAt: null,
  pendingCount: 0,
  failedCount: 0,
  conflictCount: 0,
  progress: null,
  lastError: null,
};

export const useSyncStore = create<SyncState>((set) => ({
  ...empty,
  refresh: async () => {
    set(await readSyncSnapshot(isOnline()));
  },
  syncNow: async () => {
    await synchronize("manual");
    set(await readSyncSnapshot(isOnline()));
  },
  retryFailed: async () => {
    await retryFailedOperations();
    await synchronize("retry");
    set(await readSyncSnapshot(isOnline()));
  },
}));

let wired = false;
export function wireSyncStore() {
  if (wired) return;
  wired = true;
  const refresh = () => void useSyncStore.getState().refresh();
  onSyncChange(refresh);
  onConnectivity(refresh);
  onWriteQueued(refresh);
  refresh();
}
