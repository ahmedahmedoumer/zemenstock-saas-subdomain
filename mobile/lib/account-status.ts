import { create } from "zustand";
import { deleteStored, readStored, writeStored } from "@/lib/device-store";

const key = "zemen-account-off";

type AccountStatus = {
  /** The owner switched this account off. Nothing opens until the server says otherwise, even offline. */
  off: boolean;
  hydrate: () => Promise<void>;
  setOff: (off: boolean) => void;
};

export const useAccountStatus = create<AccountStatus>((set, get) => ({
  off: false,
  hydrate: async () => {
    if ((await readStored(key).catch(() => null)) === "1") set({ off: true });
  },
  setOff: (off) => {
    if (get().off === off) return;
    set({ off });
    void (off ? writeStored(key, "1") : deleteStored(key)).catch(() => undefined);
  },
}));
