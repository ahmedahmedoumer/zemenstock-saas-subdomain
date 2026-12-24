import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { AppState, type AppStateStatus } from "react-native";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { apiUrl } from "@/lib/config";
import { desktop } from "@/lib/desktop/bridge";
import { onWriteQueued } from "@/lib/offline/bus";
import { currentSession } from "@/lib/offline/context";
import { allowTimedRetries, synchronize } from "@/lib/offline/engine";
import { restoreOfflineSession } from "@/lib/offline/session";
import { readTenantSlug } from "@/lib/tenant";

export const SYNC_TASK = "zemenstock-background-sync";

/** How often an open app looks for changes made elsewhere. Its own changes are sent right away. */
const CHECK_EVERY_MS = 60_000;

let started = false;
let online = true;
let active = true;
const listeners = new Set<(value: boolean) => void>();

TaskManager.defineTask(SYNC_TASK, async () => {
  try {
    // The system may start only this task, with no screen to restore the login first.
    if (await restoreOfflineSession(await readTenantSlug())) await synchronize();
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
  return () => {
    listeners.delete(listener);
  };
}

function reachable(state: NetInfoState) {
  return Boolean(state.isConnected && state.isInternetReachable !== false);
}

/** Nothing syncs between a sign-out and the next sign-in. */
function mayRun() {
  return online && active && Boolean(currentSession()?.userId);
}

function syncIfPossible() {
  if (mayRun()) void synchronize();
}

export async function startConnectivity() {
  if (started) {
    syncIfPossible();
    return;
  }
  started = true;
  if (desktop()) {
    // A computer's cable can be in while the internet is out, so the server itself is asked.
    NetInfo.configure({
      reachabilityUrl: `${apiUrl()}/health`,
      reachabilityMethod: "GET",
      reachabilityTest: async (answer) => answer.status < 500,
      reachabilityLongTimeout: 20_000,
    });
  }
  allowTimedRetries(mayRun);
  setOnline(reachable(await NetInfo.fetch()));
  NetInfo.addEventListener((next) => {
    const wasOnline = online;
    setOnline(reachable(next));
    if (!wasOnline) syncIfPossible();
  });
  AppState.addEventListener("change", (status: AppStateStatus) => {
    active = status !== "background";
    if (status === "active") syncIfPossible();
  });
  onWriteQueued(syncIfPossible);
  syncIfPossible();
  setInterval(syncIfPossible, CHECK_EVERY_MS);
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status === BackgroundTask.BackgroundTaskStatus.Available) {
      await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 15 });
    }
  } catch {
    // Background execution is optional. Foreground sync remains the reliable path.
  }
}

function setOnline(value: boolean) {
  if (online === value) return;
  online = value;
  for (const listener of listeners) listener(value);
}
