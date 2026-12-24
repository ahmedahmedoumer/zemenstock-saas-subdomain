import { create } from "zustand";
import { onWriteQueued } from "@/lib/offline/bus";
import { isOnline, onConnectivity } from "@/lib/offline/connectivity";
import { onSyncChange, readSyncSnapshot, synchronize } from "@/lib/offline/engine";
import { retryFailedOperations } from "@/lib/offline/queue";
import type { SyncSnapshot } from "@/lib/offline/types";

type SyncState = SyncSnapshot & {
  refresh: () => Promise<void>;
  /** Syncs now, with the changes that failed before their next turn. */
  syncNow: () => Promise<void>;
};

export const useSyncStore = create<SyncState>((set) => ({
  online: true,
  syncing: false,
  lastSyncedAt: null,
  pendingCount: 0,
  failedCount: 0,
  conflictCount: 0,
  progress: null,
  lastError: null,
  signedOut: false,
  revision: 0,
  refresh: async () => {
    set(await readSyncSnapshot(isOnline()));
  },
  syncNow: async () => {
    await retryFailedOperations();
    await synchronize();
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
