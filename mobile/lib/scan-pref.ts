import { create } from "zustand";
import { desktop } from "@/lib/desktop/bridge";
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
    // Only a phone's camera reads barcodes. A computer uses a scanner that types into the product field.
    const hidden = desktop() ? true : await readHideScanQr().catch(() => false);
    set({ hidden, ready: true });
  },
  async setHidden(hidden) {
    await writeHideScanQr(hidden);
    set({ hidden, ready: true });
  },
}));
