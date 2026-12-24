import NetInfo from "@react-native-community/netinfo";
import { AppState, type AppStateStatus } from "react-native";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { synchronize } from "@/lib/offline/engine";
import { onWriteQueued } from "@/lib/offline/bus";

export const SYNC_TASK = "zemenstock-background-sync";

let started = false;
let online = true;
const listeners = new Set<(value: boolean) => void>();

TaskManager.defineTask(SYNC_TASK, async () => {
  try {
    await synchronize("background");
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export function isOnline() {
  return online;
}

export function onConnectivity(listener: (value: boolean) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function startConnectivity() {
  if (started) return;
  started = true;
  const state = await NetInfo.fetch();
  setOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
  NetInfo.addEventListener((next) => {
    const reachable = Boolean(next.isConnected && next.isInternetReachable !== false);
    const wasOnline = online;
    setOnline(reachable);
    if (!wasOnline && reachable) void synchronize("reconnect");
  });
  AppState.addEventListener("change", (status: AppStateStatus) => {
    if (status === "active" && online) void synchronize("foreground");
  });
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status === BackgroundTask.BackgroundTaskStatus.Available) {
      await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 15 });
    }
  } catch {
    // Background execution is optional. Foreground sync remains the reliable path.
  }
  onWriteQueued(() => {
    if (online) void synchronize("write");
  });
  if (online) void synchronize("launch");
  setInterval(() => {
    if (online) void synchronize("interval");
  }, 60_000);
}

function setOnline(value: boolean) {
  online = value;
  for (const listener of listeners) listener(value);
}
