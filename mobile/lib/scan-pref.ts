import { create } from "zustand";
import { readHideScanQr, writeHideScanQr } from "@/lib/prefs";

type ScanPrefState = {
  hidden: boolean;
  ready: boolean;
  hydrate: () => Promise<void>;
  setHidden: (hidden: boolean) => Promise<void>;
};

export const useScanPref = create<ScanPrefState>((set) => ({
  hidden: false,
  ready: false,
  async hydrate() {
    const hidden = await readHideScanQr().catch(() => false);
    set({ hidden, ready: true });
  },
  async setHidden(hidden) {
    await writeHideScanQr(hidden);
    set({ hidden, ready: true });
  },
}));
