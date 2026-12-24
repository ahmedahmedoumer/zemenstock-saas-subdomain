"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { useAppearance } from "@/lib/appearance";
import { ReturnKind, ReturnSource, createReturn, getReturn, getReturnSource, money, updateReturn } from "@/lib/api";

type DraftLine = {
  productId: string;
  productName: string;
  productCode: string;
  soldQty: number;
  availableQty: number;
  unitPrice: number;
  qty: number;
};

export function ReturnForm({ kind, returnId }: { kind: ReturnKind; returnId?: string }) {
  const { t } = useAppearance();
  const sale = kind === "sale";
  const router = useRouter();
  const sourceFromQuery = useSearchParams().get("source");
  const listHref = sale ? "/sales-return" : "/purchases-return";
  const nounKey = sale ? "saleDoc" : "purchaseDoc";
  const [source, setSource] = useState<ReturnSource | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const current = returnId ? await getReturn(kind, returnId) : null;
        const sourceId = current?.sourceId ?? sourceFromQuery;
        if (!sourceId) {
          if (active) {
            const noun = t(nounKey).toLowerCase();
            setError(t("openDocChooseReturn").replaceAll("{noun}", noun));
            setReady(true);
          }
          return;
        }
        const loaded = await getReturnSource(kind, sourceId);
        if (!active) return;
        setSource(loaded);
        setNotes(current?.notes ?? "");
        setLines(
          loaded.lines.map((line) => {
            const currentQty = current?.lines.find((item) => item.productId === line.productId)?.qty ?? 0;
            return {
              productId: line.productId,
              productName: line.productName,
              productCode: line.productCode,
              soldQty: line.soldQty,
              availableQty: Math.round((line.availableQty + currentQty) * 100) / 100,
              unitPrice: line.unitPrice,
              qty: currentQty,
            };
          }),
        );
        setReady(true);
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : t("couldNotLoadThisReturn"));
          setReady(true);
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [kind, returnId, sourceFromQuery, t, nounKey]);

  const total = Math.round(lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0) * 100) / 100;

  function setQty(productId: string, raw: number) {
    setLines((current) =>
      current.map((line) => {
        if (line.productId !== productId) return line;
        const qty = Number.isFinite(raw) ? Math.round(Math.min(Math.max(raw, 0), line.availableQty) * 100) / 100 : 0;
        return { ...line, qty };
      }),
    );
  }

  function bumpQty(productId: string, delta: number) {
    const line = lines.find((item) => item.productId === productId);
    if (!line) return;
    setQty(productId, Math.round((line.qty + delta) * 100) / 100);
  }

  const heading = returnId
    ? sale
      ? t("editSaleReturn")
      : t("editPurchaseReturn")
    : sale
      ? t("saleReturnTitle")
      : t("purchaseReturnTitle");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!source) return;
    const chosen = lines.filter((line) => line.qty > 0);
    if (!chosen.length) {
      setError(t("enterReturnQtyOne"));
      return;
    }
    const over = chosen.find((line) => line.qty - line.availableQty > 0.001);
    if (over) {
      setError(t("returnExceedsAvailable").replace("{name}", over.productName).replace("{qty}", over.availableQty.toFixed(2)));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const body = { notes: notes.trim() || null, lines: chosen.map((line) => ({ productId: line.productId, qty: line.qty })) };
      if (returnId) await updateReturn(kind, returnId, body);
      else await createReturn(kind, { sourceId: source.id, ...body });
      router.push(listHref);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("couldNotSaveReturn"));
      setPending(false);
    }
  }

  if (!ready) return <p className="text-sm text-zinc-400">{t("loading")}</p>;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold text-zinc-800">{heading}</h1>
            {source ? (
              <p className="mt-1 text-sm text-zinc-500">
                {t(nounKey)} {source.reference} · {source.partyName} · {source.createdAt.slice(0, 10)}
              </p>
            ) : null}
          </div>
          <Link href={listHref} className="rounded-md border border-[#e6e6e6] px-3 py-2 text-center text-sm text-zinc-600 sm:py-1.5">
            {t("back")}
          </Link>
        </div>
        {source ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-zinc-500">
              {t(nounKey)}
              <input value={source.reference} readOnly className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-[#fafafa] px-3 text-zinc-700" />
            </label>
            <label className="block text-sm text-zinc-500">
              {t("warehouse")}
              <input value={source.warehouseName} readOnly className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-[#fafafa] px-3 text-zinc-700" />
            </label>
            <p className="text-xs text-zinc-400 sm:col-span-2">{t("returnWarehouseLocked")}</p>
          </div>
        ) : null}
        {error ? <p className="mt-3 text-sm text-rose-500">{error}</p> : null}
      </section>
      {source ? (
        <section className="overflow-hidden rounded-2xl border border-[#ececec] bg-white">
          <div className="border-b border-[#f0f0f0] bg-rose-50 px-4 py-2 text-sm text-rose-600">{t("zeroQtyNotRefunded")}</div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-[#efefef] text-xs text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">{t("product")}</th>
                  <th className="px-4 py-3 font-medium">{t("price")}</th>
                  <th className="px-4 py-3 font-medium">{sale ? t("qtySold") : t("qtyPurchased")}</th>
                  <th className="px-4 py-3 font-medium">{t("qtyReturn")}</th>
                  <th className="px-4 py-3 font-medium">{t("canReturn")}</th>
                  <th className="px-4 py-3 font-medium">{t("lineAmount")}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.productId} className="border-b border-[#f4f4f4]">
                    <td className="px-4 py-3">
                      <p className="text-zinc-800">{line.productName}</p>
                      <p className="text-xs text-zinc-400">{line.productCode}</p>
                    </td>
                    <td className="px-4 py-3">{money(line.unitPrice)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                        {line.soldQty.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center overflow-hidden rounded-md border border-[#e6e6e6]">
                        <button
                          type="button"
                          aria-label="Decrease"
                          disabled={line.qty <= 0}
                          onClick={() => bumpQty(line.productId, -1)}
                          className="h-10 w-9 bg-[var(--theme)] text-white disabled:opacity-40"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min="0"
                          max={line.availableQty}
                          step="0.01"
                          value={line.qty}
                          disabled={line.availableQty <= 0 && line.qty <= 0}
                          onChange={(event) => setQty(line.productId, Number(event.target.value))}
                          className="h-10 w-16 border-x border-[#e6e6e6] px-2 text-center"
                        />
                        <button
                          type="button"
                          aria-label="Increase"
                          disabled={line.qty >= line.availableQty}
                          onClick={() => bumpQty(line.productId, 1)}
                          className="h-10 w-9 bg-[var(--theme)] text-white disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-zinc-500">{line.availableQty.toFixed(2)}</td>
                    <td className="px-4 py-3 font-medium text-zinc-800">{money(line.qty * line.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="block px-4 pt-4 text-sm text-zinc-500">
            {t("description")}
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              placeholder={t("optionalNote")}
              className="mt-1 w-full rounded-md border border-[#e6e6e6] px-3 py-2 text-sm text-zinc-700"
            />
          </label>
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-zinc-600">
              {t("returnTotal")} <span className="font-semibold text-zinc-800">{money(total)}</span>
            </p>
            <button type="submit" disabled={pending} className="w-full rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white disabled:opacity-60 sm:w-auto">
              {pending ? t("saving") : t("saveReturn")}
            </button>
          </div>
        </section>
      ) : null}
    </form>
  );
}
