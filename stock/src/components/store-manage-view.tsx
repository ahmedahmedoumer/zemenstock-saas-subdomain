"use client";

import { FormEvent, useEffect, useState } from "react";
import { getStoreSettings, saveStoreSettings } from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { useWarehouses } from "@/lib/queries";

const fieldClass = "mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-sm text-[#222] outline-none focus:border-[#b9cdfb]";

export function StoreManageView() {
  const access = useAccess();
  const { t } = useAppearance();
  const warehouses = useWarehouses();
  const [storeName, setStoreName] = useState("");
  const [currency, setCurrency] = useState("ETB");
  const [currencySymbol, setCurrencySymbol] = useState("Br");
  const [supportEmail, setSupportEmail] = useState("");
  const [taxPercent, setTaxPercent] = useState("0");
  const [warehouseId, setWarehouseId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getStoreSettings()
      .then((settings) => {
        setStoreName(settings.storeName);
        setCurrency(settings.currency);
        setCurrencySymbol(settings.currencySymbol);
        setSupportEmail(settings.supportEmail ?? "");
        setTaxPercent(String(settings.taxPercent));
        setWarehouseId(settings.warehouse?.id ?? "");
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : t("couldNotLoadStore")));
  }, [t]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    try {
      const settings = await saveStoreSettings({
        storeName,
        currency,
        currencySymbol,
        supportEmail: supportEmail.trim() || null,
        taxPercent: Number(taxPercent) || 0,
        onlineWarehouseId: warehouseId || null,
      });
      setWarehouseId(settings.warehouse?.id ?? "");
      setError(null);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("couldNotSaveStore"));
    }
  }

  return (
    <form onSubmit={submit} className="max-w-lg space-y-3 rounded-lg border border-[#ececec] bg-white p-5">
      <h1 className="text-lg font-semibold text-zinc-800">{t("onlineStore")}</h1>
      <p className="text-sm text-zinc-500">{t("storeManageHint")}</p>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {saved ? <p className="text-sm text-emerald-600">{t("savedDot")}</p> : null}
      <label className="block text-sm text-zinc-500">
        {t("storeName")}
        <input value={storeName} onChange={(event) => setStoreName(event.target.value)} required className={fieldClass} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-zinc-500">
          {t("currency")}
          <input value={currency} onChange={(event) => setCurrency(event.target.value)} required className={fieldClass} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("symbol")}
          <input value={currencySymbol} onChange={(event) => setCurrencySymbol(event.target.value)} required className={fieldClass} />
        </label>
      </div>
      <label className="block text-sm text-zinc-500">
        {t("supportEmail")}
        <input type="email" value={supportEmail} onChange={(event) => setSupportEmail(event.target.value)} className={fieldClass} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("taxPercent")}
        <input type="number" min="0" max="100" step="0.01" value={taxPercent} onChange={(event) => setTaxPercent(event.target.value)} className={fieldClass} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("onlineWarehouse")}
        <select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} className={fieldClass}>
          <option value="">{t("automaticWarehouse")}</option>
          {(warehouses.data ?? []).map((warehouse) => (
            <option key={warehouse.id} value={warehouse.id}>
              {warehouse.name}
            </option>
          ))}
        </select>
      </label>
      {access.can("store", "edit") ? (
        <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
          {t("save")}
        </button>
      ) : null}
    </form>
  );
}
