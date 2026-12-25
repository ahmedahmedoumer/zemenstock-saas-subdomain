"use client";

import { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fillReminder,
  needsReminder,
  reminderKind,
  reminderTemplate,
  smsParts,
  type ReminderKind,
} from "@/lib/reminder-message";
import { usePageStore } from "@/lib/use-page-store";

type Cycle = "monthly" | "yearly";
type BillingStatus = "trial" | "due" | "paid";

export type ReminderClientRow = {
  id: string;
  name: string;
  slug: string;
  phone: string;
  packageName: string | null;
  cycle: Cycle | null;
  amount: number | null;
  trialEndsAt: string | null;
  expiresAt: string | null;
  billingStatus: BillingStatus | null;
  status: string;
};

type SentReminder = {
  id: string;
  batchId: string;
  tenantId: string;
  name: string;
  phone: string;
  message: string;
  createdAt: string;
};

type Audience = "all" | "needs" | ReminderKind;

const brandBlue = "#0B3D91";
const panel =
  "rounded-2xl border border-[#e7ebf5] bg-white shadow-[0_12px_40px_rgba(11,61,145,0.06)] dark:border-white/10 dark:bg-[#171a22] dark:shadow-none";
const muted = "text-zinc-500 dark:text-zinc-400";
const ink = "text-zinc-900 dark:text-zinc-100";

const audiences: { id: Audience; label: string }[] = [
  { id: "all", label: "Every client" },
  { id: "needs", label: "Needs a reminder" },
  { id: "expired", label: "Expired" },
  { id: "due", label: "Payment due" },
  { id: "trial", label: "Trial" },
  { id: "ending", label: "Expires soon" },
];

const kindCopy: Record<ReminderKind, { label: string; tone: string }> = {
  expired: { label: "Expired", tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  due: { label: "Payment due", tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  trial: { label: "Trial", tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  ending: { label: "Expires soon", tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  steady: { label: "On track", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
};

const tokens = [
  { token: "name", label: "Name" },
  { token: "phone", label: "Phone" },
  { token: "package", label: "Package" },
  { token: "amount", label: "Amount" },
  { token: "status", label: "Status" },
  { token: "expires", label: "Expires" },
];

function initials(name: string) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || "•";
}

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function matchesAudience(client: ReminderClientRow, audience: Audience) {
  if (audience === "all") return true;
  if (audience === "needs") return needsReminder(client);
  return reminderKind(client) === audience;
}

export function RemindersView({ clients }: { clients: ReminderClientRow[] }) {
  const [{ audience, query, selected, message, history, historyError, pending, error, sent }, set] = usePageStore(() => ({
    audience: "all" as Audience,
    query: "",
    selected: null as string[] | null,
    message: reminderTemplate,
    history: [] as SentReminder[],
    historyError: null as string | null,
    pending: false,
    error: null as string | null,
    sent: null as SentReminder[] | null,
  }));
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const withPhone = clients.filter((client) => client.phone.trim());
  const chosen = selected ?? withPhone.map((client) => client.id);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/reminders")
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as { message?: string; reminders?: SentReminder[] };
        if (cancelled) return;
        if (!response.ok) {
          set({ historyError: body.message || "Could not load earlier reminders." });
          return;
        }
        set({ history: body.reminders ?? [] });
      })
      .catch(() => {
        if (!cancelled) set({ historyError: "Cannot reach the server." });
      });
    return () => {
      cancelled = true;
    };
  }, [set]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return clients.filter((client) => {
      if (!matchesAudience(client, audience)) return false;
      if (!needle) return true;
      return [client.name, client.phone, client.slug, client.packageName ?? ""].some((value) => value.toLowerCase().includes(needle));
    });
  }, [clients, audience, query]);

  const selectedClients = withPhone.filter((client) => chosen.includes(client.id));
  const previewClient = selectedClients[0] ?? visible.find((client) => client.phone.trim()) ?? clients[0] ?? null;
  const preview = previewClient ? fillReminder(message, previewClient) : message;
  const parts = smsParts(preview.trim() ? preview : "");
  const visibleIds = visible.filter((client) => client.phone.trim()).map((client) => client.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => chosen.includes(id));

  function setChosen(next: string[]) {
    const phones = new Set(withPhone.map((client) => client.id));
    set({ selected: next.filter((id) => phones.has(id)) });
  }

  function toggle(id: string) {
    setChosen(chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id]);
  }

  function insertToken(token: string) {
    const snippet = `{${token}}`;
    const field = messageRef.current;
    if (!field) {
      set(({ message: current }) => ({ message: `${current}${snippet}`.slice(0, 480) }));
      return;
    }
    const start = field.selectionStart ?? message.length;
    const end = field.selectionEnd ?? message.length;
    const next = `${message.slice(0, start)}${snippet}${message.slice(end)}`.slice(0, 480);
    set({ message: next });
    requestAnimationFrame(() => {
      field.focus();
      const cursor = Math.min(start + snippet.length, next.length);
      field.setSelectionRange(cursor, cursor);
    });
  }

  async function send() {
    set({ pending: true, error: null, sent: null });
    let response: Response;
    try {
      response = await fetch("/api/admin/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, clientIds: selectedClients.map((client) => client.id) }),
      });
    } catch {
      set({ error: "Cannot reach the server.", pending: false });
      return;
    }
    const body = (await response.json().catch(() => ({}))) as { message?: string; reminders?: SentReminder[] };
    if (!response.ok || !body.reminders) {
      set({ error: body.message || "Could not save the reminder.", pending: false });
      return;
    }
    set(({ history: current }) => ({ history: [...body.reminders!, ...current].slice(0, 80) }));
    set({ sent: body.reminders, pending: false });
  }

  const batches = useMemo(() => {
    const groups: { id: string; createdAt: string; rows: SentReminder[] }[] = [];
    for (const row of history) {
      const last = groups[groups.length - 1];
      if (last && last.id === row.batchId) last.rows.push(row);
      else groups.push({ id: row.batchId, createdAt: row.createdAt, rows: [row] });
    }
    return groups;
  }, [history]);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <section className={`${panel} h-fit p-5 xl:sticky xl:top-4`}>
        <p className="text-xs font-semibold tracking-[0.14em] uppercase" style={{ color: brandBlue }}>
          SMS
        </p>
        <h2 className={`mt-1 text-lg font-bold ${ink}`}>Remind every client</h2>
        <p className={`mt-1 text-sm leading-relaxed ${muted}`}>
          One message goes to each selected phone. Name, package, and expiry are filled in for that client.
        </p>
        <label className={`mt-4 block text-sm font-medium ${ink}`}>
          Message
          <textarea
            ref={messageRef}
            value={message}
            maxLength={480}
            onChange={(event) => set({ message: event.target.value })}
            className="mt-1.5 h-28 w-full resize-none rounded-xl border border-[#e7ebf5] bg-[#f8f9fd] px-3 py-2 text-sm leading-relaxed outline-none focus:border-[#b9cdfb] dark:border-white/10 dark:bg-white/5"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {tokens.map((item) => (
            <button
              key={item.token}
              type="button"
              onClick={() => insertToken(item.token)}
              className="rounded-full border border-[#e7ebf5] bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 hover:border-[#b9cdfb] dark:border-white/10 dark:bg-transparent dark:text-zinc-300"
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className={`mt-2 text-xs ${muted}`}>
          {parts.length} characters · {parts.parts} SMS{parts.unicode ? " · Unicode" : ""}
        </p>
        <div className="mt-4 rounded-2xl bg-[#0f2748] px-4 py-3 text-white shadow-inner">
          <p className="text-[11px] font-semibold tracking-wide text-white/60 uppercase">Preview{previewClient ? ` · ${previewClient.name}` : ""}</p>
          <p className="mt-1 text-sm leading-relaxed">{preview.trim() || "The message will appear here."}</p>
          {previewClient?.phone ? <p className="mt-2 font-mono text-xs text-[#F58220]">{previewClient.phone}</p> : null}
        </div>
        {error ? (
          <p className="mt-3 rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-600 dark:text-rose-300" role="alert">
            {error}
          </p>
        ) : null}
        {sent ? (
          <p className="mt-3 rounded-xl bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
            Reminder recorded for {sent.length} phone number{sent.length === 1 ? "" : "s"}.
          </p>
        ) : null}
        <Button
          type="button"
          disabled={pending || !message.trim() || selectedClients.length === 0}
          onClick={() => void send()}
          className="mt-4 h-11 w-full text-white"
          style={{ background: brandBlue }}
        >
          {pending ? "Sending…" : `Send reminder · ${selectedClients.length}`}
        </Button>
        <p className={`mt-2 text-center text-xs ${muted}`}>
          {withPhone.length} of {clients.length} clients have a phone number.
        </p>
      </section>

      <div className="space-y-6">
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef0f6] px-5 py-4 dark:border-white/10">
            <div>
              <h2 className={`font-semibold ${ink}`}>Phone numbers</h2>
              <p className={`text-sm ${muted}`}>{selectedClients.length} selected</p>
            </div>
            <Input value={query} onChange={(event) => set({ query: event.target.value })} placeholder="Search name or phone" className="h-9 w-full sm:w-56" aria-label="Search clients" />
          </div>
          <div className="flex gap-2 overflow-x-auto px-5 py-3">
            {audiences.map((item) => {
              const active = audience === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => set({ audience: item.id })}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${active ? "text-white" : `${muted} bg-[#f4f6fb] dark:bg-white/5`}`}
                  style={active ? { background: brandBlue } : undefined}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between px-5 pb-2 text-sm">
            <span className={muted}>{visible.length} shown</span>
            <button
              type="button"
              className="font-semibold hover:underline"
              style={{ color: brandBlue }}
              onClick={() => setChosen(allVisibleSelected ? chosen.filter((id) => !visibleIds.includes(id)) : [...new Set([...chosen, ...visibleIds])])}
            >
              {allVisibleSelected ? "Clear shown" : "Select shown"}
            </button>
          </div>
          {visible.length === 0 ? (
            <p className={`px-5 py-8 text-sm ${muted}`}>{clients.length === 0 ? "No clients yet." : "No clients match this list."}</p>
          ) : (
            <ul className="divide-y divide-[#f1f3f8] dark:divide-white/5">
              {visible.map((client) => {
                const phone = client.phone.trim();
                const kind = reminderKind(client);
                const on = phone ? chosen.includes(client.id) : false;
                return (
                  <li key={client.id}>
                    <label className={`flex cursor-pointer items-center gap-3 px-5 py-3 ${phone ? "" : "cursor-not-allowed opacity-60"}`}>
                      <input
                        type="checkbox"
                        className="size-4 accent-[#0B3D91]"
                        checked={on}
                        disabled={!phone}
                        onChange={() => toggle(client.id)}
                      />
                      <span
                        className="flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                        style={{ background: on ? brandBlue : "#98a2b3" }}
                      >
                        {initials(client.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate font-semibold ${ink}`}>{client.name}</span>
                        <span className={`block truncate text-xs ${muted}`}>
                          {client.packageName ? `${client.packageName}${client.cycle ? ` · ${client.cycle}` : ""}` : client.slug}
                        </span>
                      </span>
                      <span className="hidden text-right sm:block">
                        <span className={`block font-mono text-sm font-semibold tracking-wide ${phone ? ink : muted}`}>{phone || "No phone"}</span>
                        <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${kindCopy[kind].tone}`}>{kindCopy[kind].label}</span>
                      </span>
                    </label>
                    <p className={`px-5 pb-3 font-mono text-sm font-semibold sm:hidden ${phone ? ink : muted}`}>{phone || "No phone"}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={panel}>
          <div className="border-b border-[#eef0f6] px-5 py-4 dark:border-white/10">
            <h2 className={`font-semibold ${ink}`}>Sent reminders</h2>
            <p className={`text-sm ${muted}`}>Each row keeps the phone number and the exact text.</p>
          </div>
          {historyError ? <p className="px-5 py-4 text-sm text-rose-600 dark:text-rose-300">{historyError}</p> : null}
          {batches.length === 0 && !historyError ? (
            <p className={`px-5 py-8 text-sm ${muted}`}>No reminders yet. The first one will show the phone number it was written for.</p>
          ) : (
            <ul className="divide-y divide-[#f1f3f8] dark:divide-white/5">
              {batches.map((batch) => (
                <li key={batch.id} className="px-5 py-4">
                  <p className={`text-xs font-semibold uppercase tracking-wide ${muted}`}>
                    {formatWhen(batch.createdAt)} · {batch.rows.length} number{batch.rows.length === 1 ? "" : "s"}
                  </p>
                  <ul className="mt-3 space-y-3">
                    {batch.rows.map((row) => (
                      <li key={row.id} className="rounded-xl bg-[#f8f9fd] px-3 py-3 dark:bg-white/5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className={`font-semibold ${ink}`}>{row.name}</p>
                          <p className="font-mono text-sm font-semibold" style={{ color: brandBlue }}>
                            {row.phone}
                          </p>
                        </div>
                        <p className={`mt-1 text-sm leading-relaxed ${muted}`}>{row.message}</p>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
