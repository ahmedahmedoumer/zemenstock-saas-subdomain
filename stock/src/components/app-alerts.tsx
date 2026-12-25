"use client";

import { CircleAlert } from "lucide-react";
import { useEffect } from "react";
import { create } from "zustand";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useT } from "@/lib/appearance";
import { AppAlert, pushAlert, subscribeAlerts } from "@/lib/alerts";

const toneStyle: Record<Exclude<AppAlert["tone"], "unauthorized">, string> = {
  error: "border-[#f3c1c1] bg-[#fff6f6] text-[#9b2c2c]",
  offline: "border-[#f3ddb0] bg-[#fffaf0] text-[#8a5a12]",
  online: "border-[#b7ebc9] bg-[#f4fbf6] text-[#1f7a45]",
  success: "border-[#b7ebc9] bg-[#f4fbf6] text-[#1f7a45]",
};

const useAlerts = create<{ alerts: AppAlert[] }>()(() => ({ alerts: [] }));

function dismiss(id: string) {
  useAlerts.setState((state) => ({ alerts: state.alerts.filter((item) => item.id !== id) }));
}

export function AppAlerts() {
  const t = useT();
  const alerts = useAlerts((state) => state.alerts);
  const toneTitle = {
    error: t("somethingWrong"),
    offline: t("offline"),
    online: t("backOnline"),
    success: t("done"),
  };

  useEffect(() => {
    return subscribeAlerts((alert) => {
      useAlerts.setState((state) => ({ alerts: [...state.alerts.slice(-3), alert] }));
      window.setTimeout(() => dismiss(alert.id), 6000);
    });
  }, []);

  useEffect(() => {
    function offline() {
      pushAlert("offline", "You are offline. Check the connection and try again.");
    }
    function online() {
      pushAlert("online", "Back online.");
    }
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    if (navigator.onLine === false) offline();
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, []);

  if (!alerts.length) return null;

  return (
    <div className="fixed top-20 right-4 z-[70] flex w-[min(360px,calc(100%-2rem))] flex-col gap-2">
      {alerts.map((alert) =>
        alert.tone === "unauthorized" ? (
          <Alert key={alert.id} variant="destructive" className="bg-white px-4 py-3 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
            <CircleAlert />
            <AlertTitle className="flex items-start justify-between gap-3">
              {t("notAuthorized")}
              <button
                type="button"
                aria-label="Dismiss"
                className="text-lg leading-none opacity-70"
                onClick={() => dismiss(alert.id)}
              >
                ×
              </button>
            </AlertTitle>
            <AlertDescription>{alert.message}</AlertDescription>
          </Alert>
        ) : (
        <article key={alert.id} className={`rounded-xl border px-4 py-3 shadow-[0_8px_24px_rgba(15,23,42,0.08)] ${toneStyle[alert.tone]}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">{toneTitle[alert.tone]}</p>
              <p className="mt-1 text-sm">{alert.message}</p>
            </div>
            <button
              type="button"
              aria-label="Dismiss"
              className="text-lg leading-none opacity-70"
              onClick={() => dismiss(alert.id)}
            >
              ×
            </button>
          </div>
        </article>
        ),
      )}
    </div>
  );
}
