"use client";

import { useEffect } from "react";
import { useAppearance } from "@/lib/appearance";
import { money } from "@/lib/api";
import { readPosDisplay, subscribePosDisplay, type PosDisplay } from "@/lib/pos-cart";
import { usePageStore } from "@/lib/use-page-store";

export default function CustomerScreenPage() {
  const { t } = useAppearance();
  const [{ cart }, set] = usePageStore(() => ({
    cart: null as PosDisplay | null,
  }));

  useEffect(() => subscribePosDisplay((cart) => set({ cart })), [set]);

  const current = cart ?? readPosDisplay();
  const lines = current?.lines ?? [];

  return (
    <section className="flex min-h-[70vh] flex-col rounded-2xl bg-white px-6 py-8 shadow-[0_8px_24px_rgba(15,23,42,0.04)] dark:bg-[#171a22]">
      <p className="text-sm uppercase tracking-[0.2em] text-zinc-400">{t("customerScreen")}</p>
      <h1 className="mt-2 text-3xl font-semibold text-zinc-800 dark:text-zinc-100">{current?.company || "Zemen Stock"}</h1>
      {current?.customer ? <p className="mt-1 text-sm text-zinc-500">{current.customer}</p> : null}
      {lines.length === 0 ? (
        <p className="mt-10 text-center text-lg text-zinc-500">{current?.reference ? t("posSaved").replace("{reference}", current.reference) : t("saleAppearsHere")}</p>
      ) : (
        <div className="mt-8 flex flex-1 flex-col">
          <ul className="divide-y divide-[#eceff3] dark:divide-white/10">
            {lines.map((line) => (
              <li key={line.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-lg font-semibold text-zinc-800 dark:text-zinc-100">{line.name}</p>
                  <p className="text-sm text-zinc-500">
                    {t("qty")} {line.qty}
                  </p>
                </div>
                <p className="text-lg font-semibold text-zinc-800 dark:text-zinc-100">{money(line.total)}</p>
              </li>
            ))}
          </ul>
          <div className="mt-auto border-t border-[#eceff3] pt-4 dark:border-white/10">
            <div className="flex items-center justify-between text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
              <span>{t("grandTotal")}</span>
              <span>{money(current?.total ?? 0)}</span>
            </div>
            {current && current.change > 0 ? (
              <div className="mt-2 flex items-center justify-between text-lg text-zinc-600 dark:text-zinc-300">
                <span>{t("posChange")}</span>
                <span>{money(current.change)}</span>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
