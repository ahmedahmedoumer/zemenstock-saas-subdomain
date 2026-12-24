export const POS_CART_KEY = "zemen-pos-cart";
const CHANNEL = "zemen-pos";

export type PosDisplayLine = {
  id: string;
  name: string;
  qty: number;
  total: number;
};

export type PosDisplay = {
  company: string;
  customer: string;
  lines: PosDisplayLine[];
  total: number;
  received: number;
  change: number;
  reference: string | null;
  updatedAt: number;
};

export function writePosDisplay(cart: PosDisplay) {
  if (typeof window === "undefined") return;
  const raw = JSON.stringify(cart);
  localStorage.setItem(POS_CART_KEY, raw);
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(cart);
    channel.close();
  } catch {
    /* This browser has no broadcast channel. The other tab still reads local storage. */
  }
}

export function readPosDisplay(): PosDisplay | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(POS_CART_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PosDisplay;
    if (!parsed || !Array.isArray(parsed.lines)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function subscribePosDisplay(onChange: (cart: PosDisplay | null) => void) {
  const emit = () => onChange(readPosDisplay());
  emit();
  const onStorage = (event: StorageEvent) => {
    if (event.key === POS_CART_KEY) emit();
  };
  window.addEventListener("storage", onStorage);
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event) => onChange(event.data as PosDisplay);
  } catch {
    channel = null;
  }
  return () => {
    window.removeEventListener("storage", onStorage);
    channel?.close();
  };
}
