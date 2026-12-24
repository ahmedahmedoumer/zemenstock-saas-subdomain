import { desktop } from "@/lib/desktop/bridge";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Where the web build keeps its login and choices: Windows' encrypted store in the desktop app, localStorage in a browser. */
export function webStore(): Store | null {
  return desktop()?.store ?? (typeof localStorage === "undefined" ? null : localStorage);
}
