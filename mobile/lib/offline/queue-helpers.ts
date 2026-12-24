import type { SyncQueueItem } from "@/lib/offline/types";

export function backoffMs(retryCount: number) {
  const capped = Math.min(Math.max(retryCount, 0), 6);
  return Math.min(30_000, 500 * 2 ** capped);
}

export function dependenciesReady(item: SyncQueueItem, completed: Set<string>, unresolved: Set<string>) {
  if (!item.dependsOn) return true;
  const depends = JSON.parse(item.dependsOn) as string[];
  return depends.every((id) => completed.has(id) || !unresolved.has(id));
}
