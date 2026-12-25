"use client";

import { FormEvent, useEffect } from "react";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { usePeople } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

const storageKey = "zemen-sms-campaigns";

type Campaign = {
  id: string;
  message: string;
  phones: string[];
  createdAt: string;
};

const fieldClass = "mt-1 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-sm text-[#222] outline-none focus:border-[#b9cdfb]";

function readCampaigns(): Campaign[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? "[]") as Campaign[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function SmsView() {
  const { t } = useAppearance();
  const access = useAccess();
  const people = usePeople("customer");
  const customers = (people.data ?? []).filter((person) => person.phone?.trim());
  const [{ selected, message, campaigns, saved }, set] = usePageStore(() => ({
    selected: [] as string[],
    message: "",
    campaigns: [] as Campaign[],
    saved: false,
  }));

  useEffect(() => {
    set({ campaigns: readCampaigns() });
  }, [set]);

  useEffect(() => {
    set({ selected: customers.map((person) => person.id) });
  }, [people.data, set]);

  function toggle(id: string) {
    set(({ selected: current }) => ({ selected: current.includes(id) ? current.filter((item) => item !== id) : [...current, id] }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const phones = customers.filter((person) => selected.includes(person.id)).map((person) => person.phone?.trim() ?? "").filter(Boolean);
    const next: Campaign = {
      id: crypto.randomUUID(),
      message: message.trim(),
      phones,
      createdAt: new Date().toISOString(),
    };
    const rows = [next, ...readCampaigns()];
    localStorage.setItem(storageKey, JSON.stringify(rows));
    set({ campaigns: rows, message: "", saved: true });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <form onSubmit={submit} className="space-y-3 rounded-lg border border-[#ececec] bg-white p-5">
        <h1 className="text-lg font-semibold text-zinc-800">{t("sms")}</h1>
        <p className="text-sm text-zinc-500">{t("smsIntro")}</p>
        {saved ? <p className="text-sm text-emerald-600">{t("campaignSaved")}</p> : null}
        <label className="block text-sm text-zinc-500">
          {t("message")}
          <textarea value={message} onChange={(event) => set({ message: event.target.value })} required maxLength={480} className={`${fieldClass} mt-1 h-28 py-2`} />
        </label>
        <p className="text-xs text-zinc-400">{message.trim().length}/480</p>
        <div className="max-h-72 space-y-2 overflow-auto rounded-md border border-[#f0f0f0] p-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-zinc-700">{t("customersWithPhone")}</span>
            <button type="button" className="text-[var(--theme)]" onClick={() => set({ selected: selected.length === customers.length ? [] : customers.map((person) => person.id) })}>
              {selected.length === customers.length ? t("clearSelection") : t("selectAll")}
            </button>
          </div>
          {customers.length ? (
            customers.map((person) => (
              <label key={person.id} className="flex items-center gap-2 text-sm text-zinc-600">
                <input type="checkbox" checked={selected.includes(person.id)} onChange={() => toggle(person.id)} />
                <span className="min-w-0 flex-1 truncate">{person.name}</span>
                <span className="text-zinc-400">{person.phone}</span>
              </label>
            ))
          ) : (
            <p className="text-sm text-zinc-400">{t("noCustomersWithPhone")}</p>
          )}
        </div>
        {access.can("sms", "create") ? (
          <button type="submit" disabled={!selected.length} className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white disabled:opacity-50">
            {t("saveCampaign")} · {selected.length}
          </button>
        ) : null}
      </form>
      <aside className="rounded-lg border border-[#ececec] bg-white p-5">
        <h2 className="font-semibold text-zinc-800">{t("savedCampaigns")}</h2>
        {campaigns.length ? (
          <ul className="mt-3 space-y-3">
            {campaigns.map((campaign) => (
              <li key={campaign.id} className="border-b border-[#f4f4f4] pb-3 text-sm">
                <p className="text-zinc-800">{campaign.message}</p>
                <p className="mt-1 text-xs text-zinc-400">
                  {campaign.phones.length} {campaign.phones.length === 1 ? t("numberSingular") : t("numbersPlural")} · {campaign.createdAt.slice(0, 10)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-zinc-400">{t("noCampaignsYet")}</p>
        )}
      </aside>
    </div>
  );
}