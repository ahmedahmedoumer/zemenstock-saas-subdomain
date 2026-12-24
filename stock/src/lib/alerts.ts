export type AlertTone = "error" | "offline" | "online" | "success" | "unauthorized";

export type AppAlert = {
  id: string;
  tone: AlertTone;
  message: string;
};

type Listener = (alert: AppAlert) => void;

let listener: Listener | null = null;
let last = { message: "", at: 0 };

export function subscribeAlerts(next: Listener) {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

export function pushAlert(tone: AlertTone, message: string) {
  const now = Date.now();
  if (message === last.message && now - last.at < 2000) return;
  last = { message, at: now };
  listener?.({ id: `${now}-${Math.random().toString(36).slice(2, 8)}`, tone, message });
}

export function reportError(error: unknown, fallback = "Something went wrong") {
  const message = error instanceof Error ? error.message : typeof error === "string" && error ? error : fallback;
  pushAlert("error", message);
}
