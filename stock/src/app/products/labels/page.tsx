"use client";

import { FormEvent, useEffect, useMemo } from "react";
import { Product, getProducts, money } from "@/lib/api";
import { useAppearance } from "@/lib/appearance";
import { usePageStore } from "@/lib/use-page-store";

export default function PrintLabelsPage() {
  const { t } = useAppearance();
  const [{ products, selected, copies, error }, set] = usePageStore(() => ({
    products: [] as Product[],
    selected: {} as Record<string, boolean>,
    copies: {} as Record<string, number>,
    error: null as string | null,
  }));

  useEffect(() => {
    getProducts()
      .then((rows) => {
        set({
          products: rows,
          selected: Object.fromEntries(rows.map((product) => [product.id, false])),
          copies: Object.fromEntries(rows.map((product) => [product.id, 1])),
        });
      })
      .catch((cause: unknown) => set({ error: cause instanceof Error ? cause.message : t("couldNotLoadProducts") }));
  }, [t, set]);

  const chosen = useMemo(() => products.filter((product) => selected[product.id]), [products, selected]);

  function printLabels(event: FormEvent) {
    event.preventDefault();
    const labels = chosen.flatMap((product) => Array.from({ length: Math.max(1, copies[product.id] || 1) }, () => product));
    if (!labels.length) {
      set({ error: t("chooseAtLeastOneProduct") });
      return;
    }
    const popup = window.open("", "_blank", "noopener,noreferrer");
    if (!popup) return;
    const cards = labels
      .map(
        (product) =>
          `<article><strong>${escapeHtml(product.name)}</strong><p>${escapeHtml(product.code)}</p><b>${escapeHtml(money(product.price))}</b></article>`,
      )
      .join("");
    popup.document.write(
      `<!DOCTYPE html><html><head><title>Labels</title><style>body{font-family:sans-serif}main{display:flex;flex-wrap:wrap;gap:8px}article{width:180px;border:1px solid #ccc;padding:10px}p{margin:4px 0;letter-spacing:1px}</style></head><body><main>${cards}</main><script>print()<\/script></body></html>`,
    );
    popup.document.close();
  }

  return (
    <form onSubmit={printLabels} className="space-y-4 rounded-2xl border border-[#eef0f6] bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-zinc-800">{t("printLabels")}</h1>
        <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
          {t("printCount").replace("{count}", chosen.length ? String(chosen.length) : "")}
        </button>
      </div>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <div className="overflow-hidden rounded-xl border border-[#eee]">
        {products.map((product) => (
          <label key={product.id} className="flex items-center gap-3 border-b border-[#f4f4f4] px-4 py-3 text-sm last:border-b-0">
            <input
              type="checkbox"
              checked={Boolean(selected[product.id])}
              onChange={(event) => set({ selected: { ...selected, [product.id]: event.target.checked } })}
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-zinc-800">{product.name}</span>
              <span className="text-zinc-400">{product.code}</span>
            </span>
            <span className="text-zinc-600">{money(product.price)}</span>
            <input
              type="number"
              min={1}
              value={copies[product.id] ?? 1}
              onChange={(event) => set({ copies: { ...copies, [product.id]: Number(event.target.value) } })}
              className="h-9 w-16 rounded-md border border-[#e6e6e6] px-2"
              aria-label={`Copies of ${product.name}`}
            />
          </label>
        ))}
        {!products.length && !error ? <p className="px-4 py-6 text-sm text-zinc-400">{t("loadingProducts")}</p> : null}
      </div>
    </form>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}
