import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/** False on the server and while the page takes over its markup, true afterwards. */
export function useHydrated() {
  return useSyncExternalStore(never, () => true, () => false);
}
