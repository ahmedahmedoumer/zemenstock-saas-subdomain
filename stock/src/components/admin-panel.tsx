"use client";

import Image from "next/image";
import { FormEvent, useEffect, useMemo, useRef, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { allPackageModules, packageModules } from "@/lib/package-modules";
import { slugError, slugifyStockName, stockOrigin } from "@/lib/tenant";
import { RemindersView } from "@/components/admin-reminders";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { needsReminder } from "@/lib/reminder-message";
import { usePageStore } from "@/lib/use-page-store";

type Cycle = "monthly" | "yearly";
type BillingStatus = "trial" | "due" | "paid";

type ClientRow = {
  id: string;
  name: string;
  slug: string;
  phone: string;
  email: string;
  ownerEmail: string;
  status: string;
  createdAt: string;
  url: string | null;
  subscriptionId: string | null;
  packageId: string | null;
  packageName: string | null;
  cycle: Cycle | null;
  amount: number | null;
  trialEndsAt: string | null;
  expiresAt: string | null;
  billingStatus: BillingStatus | null;
};

type PackageRow = {
  id: string;
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  trialDays: number;
  modules: string[];
  maxProducts: number | null;
  maxWarehouses: number | null;
  createdAt: string;
};

type PaymentRow = {
  id: string;
  tenantId: string;
  clientName: string;
  slug: string;
  packageName: string;
  cycle: Cycle;
  amount: number;
  trialEndsAt: string | null;
  expiresAt: string | null;
  status: BillingStatus;
  paidAt: string | null;
  createdAt: string;
};

type DeskData = {
  clients: ClientRow[];
  packages: PackageRow[];
  payments: PaymentRow[];
};

type Tab = "dashboard" | "clients" | "packages" | "payments" | "reminders";

const tabs: { id: Tab; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "clients", label: "Clients" },
  { id: "reminders", label: "Reminders" },
  { id: "packages", label: "Packages" },
  { id: "payments", label: "Payments" },
];

const seededEmail = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_ADMIN_EMAIL || "admin@zemenstock.local" : "";
const seededPassword = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_ADMIN_PASSWORD || "ZemenAdmin123" : "";
const showSeededAccount = process.env.NODE_ENV === "development";

function addressLabel(url: string | null, slug: string) {
  return url ?? stockOrigin(slug) ?? `${slug}.…`;
}

function formatWhen(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function formatMoney(value: number) {
  return `$ ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function hasExpired(value: string | null) {
  return Boolean(value) && new Date(value as string).getTime() <= Date.now();
}

/** The value a date input needs for a stored moment, in the admin's own time zone. */
function dateInputValue(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function limitLabel(pack: PackageRow) {
  const products = pack.maxProducts == null ? "Unlimited products" : `${pack.maxProducts} products`;
  const warehouses = pack.maxWarehouses == null ? "unlimited warehouses" : `${pack.maxWarehouses} warehouse${pack.maxWarehouses === 1 ? "" : "s"}`;
  return `${products}, ${warehouses}`;
}

const brandBlue = "#0B3D91";
const brandOrange = "#F58220";

const panel =
  "rounded-2xl border border-[#e7ebf5] bg-white shadow-[0_12px_40px_rgba(11,61,145,0.06)] dark:border-white/10 dark:bg-[#171a22] dark:shadow-none";
const panelHead = "border-b border-[#eef0f6] px-5 py-4 dark:border-white/10";
const muted = "text-zinc-500 dark:text-zinc-400";
const ink = "text-zinc-900 dark:text-zinc-100";
const rowLine = "border-t border-[#f1f3f8] dark:border-white/5";
const soft = "bg-[#f4f6fb] dark:bg-white/5";

function fieldClass() {
  return "mt-1.5 h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:border-white/15";
}

function BrandMark({ size = 40 }: { size?: number }) {
  return <Image src="/brand/icon.png" alt="" width={size} height={size} className="rounded-[22%] shadow-sm" priority />;
}

function StatusPill({ tone, children }: { tone: "good" | "warn" | "bad" | "neutral"; children: ReactNode }) {
  const styles = {
    good: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    warn: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
    bad: "bg-rose-500/10 text-rose-600 dark:text-rose-300",
    neutral: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300",
  } as const;
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${styles[tone]}`}>{children}</span>;
}

export function AdminPanel() {
  const { data: session, isPending } = authClient.useSession();
  const userId = session?.user?.id;
  const [{ desk, loadError, signingIn, signInError, tab }, set] = usePageStore(() => ({
    desk: null as DeskData | null,
    loadError: null as string | null,
    signingIn: false,
    signInError: null as string | null,
    tab: "dashboard" as Tab,
  }));

  useEffect(() => {
    if (isPending || !userId) {
      set({ desk: null });
      return;
    }
    let cancelled = false;
    set({ loadError: null });
    fetch("/api/admin/overview")
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as { message?: string } & Partial<DeskData>;
        if (cancelled) return;
        if (response.status === 403) {
          set({ loadError: body.message || "That account cannot manage clients." });
          await authClient.signOut();
          return;
        }
        if (!response.ok) {
          set({ loadError: body.message || "Could not load the admin desk.", desk: { clients: [], packages: [], payments: [] } });
          return;
        }
        set({ desk: { clients: body.clients ?? [], packages: body.packages ?? [], payments: body.payments ?? [] } });
      })
      .catch(() => {
        if (!cancelled) set({ loadError: "Cannot reach the server. The connection failed." });
      });
    return () => {
      cancelled = true;
    };
  }, [isPending, userId, set]);

  async function onSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    set({ signingIn: true, signInError: null });
    const result = await authClient.signIn.email({
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
    if (result.error) {
      set({ signInError: result.error.message || "Could not sign in.", signingIn: false });
      return;
    }
    set({ signingIn: false });
  }

  if (isPending || (session?.user && desk === null && !loadError)) {
    return <main className="min-h-screen bg-[#f0f3fa] dark:bg-[#0f1218]" style={{ ["--theme" as string]: brandBlue }} />;
  }

  if (!session?.user || !desk) {
    return (
      <main
        className="relative flex h-dvh items-center justify-center overflow-y-auto px-4 py-10"
        style={{ ["--theme" as string]: brandBlue, background: "linear-gradient(160deg, #eef3fb 0%, #f7f8fc 42%, #fff7ef 100%)" }}
      >
        <div className="pointer-events-none absolute -left-24 top-10 h-64 w-64 rounded-full opacity-30" style={{ background: brandBlue }} />
        <div className="pointer-events-none absolute -right-16 bottom-0 h-72 w-72 rounded-full opacity-25" style={{ background: brandOrange }} />
        <section className={`${panel} relative w-full max-w-md p-6 sm:p-8`}>
          <div className="flex items-center gap-3">
            <BrandMark size={48} />
            <div>
              <p className="text-xs font-semibold tracking-[0.14em] uppercase" style={{ color: brandBlue }}>
                Platform
              </p>
              <h1 className={`text-xl font-bold ${ink}`}>
                Zemen <span style={{ color: brandOrange }}>Stock</span>
              </h1>
            </div>
          </div>
          <p className={`mt-3 text-sm leading-relaxed ${muted}`}>Clients, packages, and payments. Each business still signs in on its own address.</p>
          <form onSubmit={onSignIn} className="mt-6 space-y-4">
            <label className={`block text-sm ${muted}`}>
              Email
              <Input name="email" type="email" required autoComplete="username" defaultValue={showSeededAccount ? seededEmail : undefined} className="mt-1.5 h-10" />
            </label>
            <label className={`block text-sm ${muted}`}>
              Password
              <Input
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="current-password"
                defaultValue={showSeededAccount ? seededPassword : undefined}
                className="mt-1.5 h-10"
              />
            </label>
            {signInError || loadError ? (
              <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-600 dark:text-rose-300" role="alert">
                {signInError || loadError}
              </p>
            ) : null}
            <Button type="submit" disabled={signingIn} className="h-11 w-full text-white" style={{ background: brandBlue }}>
              {signingIn ? "Please wait…" : "Sign in"}
            </Button>
          </form>
          <a href="/" className="mt-5 inline-block text-sm font-medium hover:underline" style={{ color: brandBlue }}>
            Back to the landing page
          </a>
        </section>
      </main>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#f0f3fa] text-zinc-800 dark:bg-[#0f1218] dark:text-zinc-100 lg:flex-row" style={{ ["--theme" as string]: brandBlue }}>
      <aside className="border-b border-[#e7eaf3] bg-white dark:border-white/10 dark:bg-[#12151c] lg:flex lg:h-full lg:w-60 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="flex items-center gap-3 px-5 py-5">
          <BrandMark size={40} />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.16em] uppercase" style={{ color: brandBlue }}>
              Admin
            </p>
            <p className={`truncate font-bold ${ink}`}>
              Zemen <span style={{ color: brandOrange }}>Stock</span>
            </p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:gap-1 lg:px-3">
          {tabs.map((item) => {
            const active = tab === item.id;
            const remindCount = item.id === "reminders" ? desk.clients.filter((client) => client.phone.trim() && needsReminder(client)).length : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => set({ tab: item.id })}
                className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                  active ? "text-white shadow-sm" : `${muted} hover:bg-[#f4f6fb] dark:hover:bg-white/5`
                }`}
                style={active ? { background: brandBlue } : undefined}
              >
                <span className="flex-1">{item.label}</span>
                {remindCount > 0 ? (
                  <span className={`rounded-full px-1.5 text-[11px] ${active ? "bg-white/20 text-white" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"}`}>
                    {remindCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
        <div className={`hidden border-t border-[#eef0f6] px-4 py-4 text-xs lg:block dark:border-white/10 ${muted}`}>
          Manage stocks without opening a client desk.
        </div>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-[#e7eaf3] bg-white/90 px-5 py-4 backdrop-blur dark:border-white/10 dark:bg-[#12151c]/90">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: brandOrange }}>
              Platform desk
            </p>
            <h1 className={`text-lg font-bold ${ink}`}>{tabs.find((item) => item.id === tab)?.label}</h1>
          </div>
          <div className="flex items-center gap-3 text-sm sm:gap-4">
            <span className={`hidden truncate sm:inline ${muted}`}>{session.user.email}</span>
            <a href="/" className={`${muted} hover:text-[var(--theme)]`}>
              Landing
            </a>
            <button type="button" className="font-semibold hover:underline" style={{ color: brandBlue }} onClick={() => void authClient.signOut()}>
              Sign out
            </button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
          {loadError ? <p className="mb-4 rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-600 dark:text-rose-300">{loadError}</p> : null}
          {tab === "dashboard" ? <DashboardView desk={desk} onOpen={(tab) => set({ tab })} /> : null}
          {tab === "clients" ? <ClientsView desk={desk} onDesk={(desk) => set({ desk })} /> : null}
          {tab === "reminders" ? <RemindersView clients={desk.clients} /> : null}
          {tab === "packages" ? <PackagesView desk={desk} onDesk={(desk) => set({ desk })} /> : null}
          {tab === "payments" ? <PaymentsView desk={desk} onDesk={(desk) => set({ desk })} /> : null}
        </main>
      </div>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <article className={`${panel} px-5 py-4`}>
      <p className={`text-sm ${muted}`}>{label}</p>
      <p className={`mt-1 text-2xl font-bold tracking-tight ${ink}`} style={accent ? { color: accent } : undefined}>
        {value}
      </p>
    </article>
  );
}

function DashboardView({ desk, onOpen }: { desk: DeskData; onOpen: (tab: Tab) => void }) {
  const active = desk.clients.filter((client) => client.status === "active").length;
  const trials = desk.payments.filter((payment) => payment.status === "trial").length;
  const due = desk.payments.filter((payment) => payment.status === "due");
  const collected = desk.payments.filter((payment) => payment.status === "paid").reduce((sum, payment) => sum + payment.amount, 0);
  const recent = desk.clients.slice(0, 5);
  const phones = desk.clients.filter((client) => client.phone.trim()).length;
  const remind = desk.clients.filter((client) => client.phone.trim() && needsReminder(client)).length;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Clients" value={String(desk.clients.length)} accent={brandBlue} />
        <Stat label="Active stocks" value={String(active)} />
        <Stat label="Free trials" value={String(trials)} accent={brandOrange} />
        <Stat label="Collected" value={formatMoney(collected)} />
      </div>
      <button type="button" onClick={() => onOpen("reminders")} className={`${panel} flex w-full items-center justify-between gap-4 px-5 py-4 text-left`}>
        <span>
          <span className={`block font-semibold ${ink}`}>SMS reminders</span>
          <span className={`mt-0.5 block text-sm ${muted}`}>
            {phones} phone number{phones === 1 ? "" : "s"} on file
            {remind > 0 ? ` · ${remind} should hear from you` : ""}.
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold" style={{ color: brandBlue }}>
          Write a reminder
        </span>
      </button>
      <section className={panel}>
        <div className={`flex items-center justify-between ${panelHead}`}>
          <div>
            <h2 className={`font-semibold ${ink}`}>Recent clients</h2>
            <p className={`text-sm ${muted}`}>
              {due.length} payment{due.length === 1 ? "" : "s"} waiting.
            </p>
          </div>
          <button type="button" className="text-sm font-semibold hover:underline" style={{ color: brandBlue }} onClick={() => onOpen("clients")}>
            Open clients
          </button>
        </div>
        {recent.length === 0 ? (
          <p className={`px-5 py-8 text-sm ${muted}`}>No clients yet.</p>
        ) : (
          <ul>
            {recent.map((client) => (
              <li key={client.id} className={`flex items-center justify-between gap-3 px-5 py-3 text-sm ${rowLine}`}>
                <span>
                  <span className={`font-semibold ${ink}`}>{client.name}</span>
                  <span className={`mt-0.5 block ${muted}`}>{client.packageName ? `${client.packageName} · ${client.cycle}` : "No package yet"}</span>
                </span>
                <span className={muted}>{formatWhen(client.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ClientsView({ desk, onDesk }: { desk: DeskData; onDesk: (desk: DeskData) => void }) {
  const [{ query, creating, notice }, set] = usePageStore(() => ({
    query: "",
    creating: false,
    notice: null as string | null,
  }));
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return desk.clients;
    return desk.clients.filter((client) =>
      [client.name, client.slug, client.email, client.ownerEmail, client.phone, client.packageName ?? ""].some((value) =>
        value.toLowerCase().includes(needle),
      ),
    );
  }, [desk.clients, query]);

  function replaceClient(next: ClientRow, prepend = false) {
    const exists = desk.clients.some((row) => row.id === next.id);
    const clients = exists && !prepend ? desk.clients.map((row) => (row.id === next.id ? next : row)) : [next, ...desk.clients.filter((row) => row.id !== next.id)];
    onDesk({ ...desk, clients, payments: syncPayment(desk.payments, next) });
  }

  return (
    <section className={`mx-auto max-w-5xl ${panel}`}>
      <div className={`flex flex-wrap items-center justify-between gap-3 ${panelHead}`}>
        <div>
          <h2 className={`font-semibold ${ink}`}>{desk.clients.length} clients</h2>
          <p className={`text-sm ${muted}`}>Each client selects a package when the stock is created.</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Input value={query} onChange={(event) => set({ query: event.target.value })} placeholder="Search clients" className="h-9 w-full sm:w-56" aria-label="Search clients" />
          <Button type="button" variant="brand" onClick={() => set({ creating: true })}>
            Create client
          </Button>
        </div>
      </div>
      {notice ? <p className="px-5 pt-4 text-sm text-emerald-600 dark:text-emerald-300">{notice}</p> : null}
      {shown.length === 0 ? (
        <p className={`px-5 py-8 text-sm ${muted}`}>{desk.clients.length === 0 ? "No clients yet." : "No clients match that search."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className={`text-xs uppercase tracking-wide ${muted}`}>
              <tr>
                <th className="px-5 py-3 font-semibold">Business</th>
                <th className="px-3 py-3 font-semibold">Phone</th>
                <th className="px-3 py-3 font-semibold">Package</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold"> </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((client) => (
                <ClientLine key={client.id} client={client} packages={desk.packages} onChange={replaceClient} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating ? (
        <CreateClientForm
          packages={desk.packages}
          onCancel={() => set({ creating: false })}
          onCreated={(client) => {
            replaceClient(client, true);
            set({ creating: false, notice: `Created ${addressLabel(client.url, client.slug)} on ${client.packageName}.` });
          }}
        />
      ) : null}
    </section>
  );
}

function syncPayment(payments: PaymentRow[], client: ClientRow): PaymentRow[] {
  const rest = payments.filter((row) => row.tenantId !== client.id);
  if (!client.subscriptionId || !client.packageId || !client.cycle || client.amount == null || !client.billingStatus || !client.packageName) return rest;
  const existing = payments.find((row) => row.tenantId === client.id);
  const next: PaymentRow = {
    id: client.subscriptionId,
    tenantId: client.id,
    clientName: client.name,
    slug: client.slug,
    packageName: client.packageName,
    cycle: client.cycle,
    amount: client.amount,
    trialEndsAt: client.trialEndsAt,
    expiresAt: client.expiresAt,
    status: client.billingStatus,
    paidAt: client.billingStatus === "paid" ? (existing?.paidAt ?? new Date().toISOString()) : null,
    createdAt: existing?.createdAt ?? client.createdAt,
  };
  return [next, ...rest];
}

function CreateClientForm({
  packages,
  onCancel,
  onCreated,
}: {
  packages: PackageRow[];
  onCancel: () => void;
  onCreated: (client: ClientRow) => void;
}) {
  const [{ stockName, packageId, cycle, error, pending, availability, checking }, set] = usePageStore(() => ({
    stockName: "",
    packageId: packages[0]?.id ?? "",
    cycle: "monthly" as Cycle,
    error: null as string | null,
    pending: false,
    availability: null as { available?: boolean | null; message?: string | null; slug?: string | null; url?: string | null } | null,
    checking: false,
  }));
  const slug = slugifyStockName(stockName);
  const nameProblem = stockName.trim() ? (!slug ? "Use a business name with at least two letters or numbers." : slugError(slug)) : null;
  const selected = packages.find((item) => item.id === packageId) ?? null;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !pending) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, pending]);

  useEffect(() => {
    if (!stockName.trim() || nameProblem || !slug) {
      set({ availability: null, checking: false });
      return;
    }
    set({ availability: null });
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      set({ checking: true });
      fetch(`/api/tenants/register?name=${encodeURIComponent(stockName)}`, { signal: controller.signal })
        .then(async (response) => set({ availability: (await response.json().catch(() => ({}))) as { available?: boolean | null; message?: string | null; slug?: string | null; url?: string | null } }))
        .catch((reason: unknown) => {
          if (reason instanceof DOMException && reason.name === "AbortError") return;
          set({ availability: null });
        })
        .finally(() => {
          if (!controller.signal.aborted) set({ checking: false });
        });
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [stockName, slug, nameProblem, set]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) {
      set({ error: "Create a package before adding a client." });
      return;
    }
    if (nameProblem || taken) {
      set({ error: nameProblem || "This address already exists. Try another name." });
      return;
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    set({ pending: true, error: null });
    let response: Response;
    try {
      response = await fetch("/api/admin/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stockName,
          phone: String(form.get("phone") ?? "").trim(),
          email: String(form.get("email") ?? "").trim(),
          ownerEmail: String(form.get("ownerEmail") ?? "").trim(),
          password: String(form.get("password") ?? ""),
          packageId: selected.id,
          cycle,
        }),
      });
    } catch {
      set({ error: "Cannot reach the server. The connection failed.", pending: false });
      return;
    }
    const body = (await response.json().catch(() => ({}))) as { message?: string; client?: ClientRow };
    if (!response.ok || !body.client) {
      set({ error: body.message || "Could not create the client.", pending: false });
      return;
    }
    onCreated(body.client);
    set({ stockName: "", pending: false });
    formElement.reset();
  }

  const current = availability?.slug === slug ? availability : null;
  const taken = current?.available === false;
  const free = current?.available === true;
  const preview = slug && !nameProblem ? addressLabel(availability?.slug === slug ? availability.url ?? null : null, slug) : null;
  const price = selected ? (cycle === "yearly" ? selected.yearlyPrice : selected.monthlyPrice) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0b1220]/55 p-4 backdrop-blur-[2px] sm:py-10"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="create-client-title" className={`${panel} my-auto w-full max-w-2xl`}>
        <div className={`${panelHead} flex items-start justify-between gap-4`}>
          <div>
            <h3 id="create-client-title" className={`text-lg font-semibold ${ink}`}>
              Create client
            </h3>
            <p className={`mt-1 text-sm ${muted}`}>The business name becomes their address. Choose the package and monthly or yearly price.</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            disabled={pending}
            onClick={onCancel}
            className="rounded-full px-2 text-2xl leading-none text-zinc-400 hover:text-zinc-700 disabled:opacity-40 dark:hover:text-zinc-200"
          >
            ×
          </button>
        </div>
        <form onSubmit={onSubmit} className="grid gap-3 px-5 py-5 md:grid-cols-2">
      <label className="block text-sm text-zinc-600 dark:text-zinc-300">
        Business name
        <Input name="stockName" required minLength={2} autoFocus value={stockName} onChange={(event) => set({ stockName: event.target.value })} className="mt-1.5 h-10" placeholder="Abebe Shop" />
      </label>
      <label className="block text-sm text-zinc-600">
        Package
        <select className={fieldClass()} value={packageId} onChange={(event) => set({ packageId: event.target.value })} required disabled={packages.length === 0}>
          {packages.length === 0 ? <option value="">No packages yet</option> : null}
          {packages.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className={`rounded-xl px-3 py-2 text-sm md:col-span-2 ${taken || nameProblem ? "bg-rose-500/10 text-rose-600 dark:text-rose-300" : free ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : `${soft} ${muted}`}`}>
        {preview ? <p className="break-all font-semibold">{preview}</p> : null}
        <p className={preview ? "mt-1" : undefined}>
          {nameProblem
            ? nameProblem
            : !preview
              ? "The name has to be unique."
              : checking
                ? "Checking if this address is available…"
                : taken
                  ? "This address already exists. Try another name."
                  : free
                    ? "This address is available."
                    : `Address: ${preview}`}
        </p>
      </div>
      <fieldset className="md:col-span-2">
        <legend className="text-sm text-zinc-600">Billing</legend>
        <div className="mt-1.5 flex flex-wrap gap-3">
          {(["monthly", "yearly"] as const).map((option) => (
            <label key={option} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${soft}`}>
              <input type="radio" name="cycle" value={option} checked={cycle === option} onChange={() => set({ cycle: option })} />
              {option === "monthly" ? "Monthly" : "Yearly"}
              {selected ? <span className="text-zinc-500">{formatMoney(option === "monthly" ? selected.monthlyPrice : selected.yearlyPrice)}</span> : null}
            </label>
          ))}
        </div>
        {selected ? (
          <p className="mt-2 text-sm text-zinc-500">
            {selected.trialDays > 0
              ? `${selected.trialDays} day free trial, then ${formatMoney(price ?? 0)} ${cycle}.`
              : price
                ? `Billing starts now at ${formatMoney(price)} ${cycle}. The stock opens once the first payment is marked paid.`
                : "This package is free and does not expire."}
          </p>
        ) : (
          <p className="mt-2 text-sm text-[#ef5350]">Create a package first. Open the Packages tab.</p>
        )}
      </fieldset>
      <label className="block text-sm text-zinc-600">
        Phone
        <Input name="phone" type="tel" required autoComplete="off" className="mt-1.5 h-10" placeholder="+2519…" />
      </label>
      <label className="block text-sm text-zinc-600">
        Business email
        <Input name="email" type="email" required autoComplete="off" className="mt-1.5 h-10" />
      </label>
      <label className="block text-sm text-zinc-600">
        Owner email
        <Input name="ownerEmail" type="email" required autoComplete="off" className="mt-1.5 h-10" />
      </label>
      <label className="block text-sm text-zinc-600">
        Password
        <Input name="password" type="password" required minLength={8} autoComplete="new-password" className="mt-1.5 h-10" />
      </label>
      {error ? (
        <p className="rounded-xl bg-[#fff6f6] px-3 py-2 text-sm text-[#ef5350] md:col-span-2" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 md:col-span-2">
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !selected || Boolean(nameProblem) || taken} className="h-10 text-white" style={{ background: brandBlue }}>
          {pending ? "Creating…" : "Create client"}
        </Button>
      </div>
        </form>
      </section>
    </div>
  );
}

function ClientLine({
  client,
  packages,
  onChange,
}: {
  client: ClientRow;
  packages: PackageRow[];
  onChange: (client: ClientRow) => void;
}) {
  const [{ pending, error }, set] = usePageStore(() => ({
    pending: false,
    error: null as string | null,
  }));
  const nextStatus = client.status === "active" ? "suspended" : "active";
  const chosen = packages.find((item) => item.id === client.packageId) ?? null;

  async function patch(body: Record<string, string | null>) {
    set({ pending: true, error: null });
    let response: Response;
    try {
      response = await fetch(`/api/admin/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      set({ error: "Cannot reach the server.", pending: false });
      return;
    }
    const payload = (await response.json().catch(() => ({}))) as { message?: string; client?: ClientRow };
    if (!response.ok || !payload.client) {
      set({ error: payload.message || "Could not update the client.", pending: false });
      return;
    }
    onChange(payload.client);
    set({ pending: false });
  }

  return (
    <tr className={`${rowLine} align-top`}>
      <td className="px-5 py-3">
        <p className={`font-semibold ${ink}`}>{client.name}</p>
        {client.url ? (
          <a href={`${client.url}/login`} className="font-medium hover:underline" style={{ color: brandBlue }} target="_blank" rel="noreferrer">
            {addressLabel(client.url, client.slug)}
          </a>
        ) : (
          <p className={muted}>{client.slug}</p>
        )}
        <p className={muted}>{client.ownerEmail}</p>
      </td>
      <td className="px-3 py-3">
        <p className={`font-mono text-sm font-semibold tabular-nums ${client.phone.trim() ? ink : muted}`}>{client.phone.trim() || "No phone"}</p>
      </td>
      <td className="px-3 py-3">
        <select
          className="h-9 w-full min-w-36 rounded-lg border border-input bg-transparent px-2 text-sm"
          value={client.packageId ?? ""}
          disabled={pending || packages.length === 0}
          onChange={(event) => {
            const packageId = event.target.value;
            if (!packageId || packageId === client.packageId) return;
            void patch({ packageId, cycle: client.cycle ?? "monthly" });
          }}
        >
          <option value="">{packages.length === 0 ? "No packages" : "Select package"}</option>
          {packages.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          className="mt-2 h-9 w-full min-w-36 rounded-lg border border-input bg-transparent px-2 text-sm"
          value={client.cycle ?? "monthly"}
          disabled={pending || !client.packageId}
          onChange={(event) => {
            const cycle = event.target.value;
            if (!client.packageId || cycle === (client.cycle ?? "monthly")) return;
            void patch({ packageId: client.packageId, cycle });
          }}
        >
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
        {chosen && client.cycle ? <p className="mt-1 text-xs text-zinc-400">{formatMoney(client.cycle === "yearly" ? chosen.yearlyPrice : chosen.monthlyPrice)}</p> : null}
        {client.billingStatus === "trial" && client.trialEndsAt ? <p className="mt-1 text-xs text-zinc-400">Trial until {formatWhen(client.trialEndsAt)}</p> : null}
        {client.packageId ? (
          <label className="mt-2 block text-xs text-zinc-400">
            Expires
            <input
              type="date"
              className="mt-1 h-9 w-full min-w-36 rounded-lg border border-input bg-transparent px-2 text-sm text-zinc-800"
              value={dateInputValue(client.expiresAt)}
              disabled={pending}
              onChange={(event) => {
                const day = event.target.value;
                void patch({ expiresAt: day ? new Date(`${day}T23:59:59`).toISOString() : null });
              }}
            />
            <span className="mt-1 block">{client.expiresAt ? "The stock stops working after this day." : "No expiry date."}</span>
          </label>
        ) : null}
        {error ? <p className="mt-1 text-xs text-[#ef5350]">{error}</p> : null}
      </td>
      <td className="px-3 py-3">
        <StatusPill tone={client.status === "active" ? "good" : "bad"}>{client.status}</StatusPill>
        {hasExpired(client.expiresAt) ? <p className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300">Package expired</p> : null}
      </td>
      <td className="px-5 py-3 text-right">
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => void patch({ status: nextStatus })}>
          {pending ? "Saving…" : nextStatus === "suspended" ? "Suspend" : "Activate"}
        </Button>
      </td>
    </tr>
  );
}

function PackagesView({ desk, onDesk }: { desk: DeskData; onDesk: (desk: DeskData) => void }) {
  const [{ creating, editingId }, set] = usePageStore(() => ({
    creating: false,
    editingId: null as string | null,
  }));
  const formRef = useRef<HTMLDivElement>(null);
  const editing = desk.packages.find((item) => item.id === editingId) ?? null;
  const formOpen = creating || Boolean(editing);

  useEffect(() => {
    if (formOpen) formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [formOpen, editingId]);

  function clientsOn(id: string) {
    return desk.clients.filter((client) => client.packageId === id).length;
  }

  return (
    <section className={`mx-auto max-w-5xl ${panel}`}>
      <div className={`flex flex-wrap items-center justify-between gap-3 ${panelHead}`}>
        <div>
          <h2 className={`font-semibold ${ink}`}>{desk.packages.length} packages</h2>
          <p className={`text-sm ${muted}`}>Set the price, the free trial, which modules are on, and how many products and warehouses a client can keep.</p>
        </div>
        <Button
          type="button"
          variant="brand"
          onClick={() => {
            set({ editingId: null });
            set(({ creating: open }) => ({ creating: !open || Boolean(editing) }));
          }}
        >
          {creating ? "Close" : "Create package"}
        </Button>
      </div>
      {desk.packages.length === 0 ? (
        <p className={`px-5 py-8 text-sm ${muted}`}>No packages yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className={`text-xs uppercase tracking-wide ${muted}`}>
              <tr>
                <th className="px-5 py-3 font-semibold">Name</th>
                <th className="px-3 py-3 font-semibold">Price</th>
                <th className="px-3 py-3 font-semibold">Free trial</th>
                <th className="px-3 py-3 font-semibold">Modules and limits</th>
                <th className="px-5 py-3 font-semibold"> </th>
              </tr>
            </thead>
            <tbody>
              {desk.packages.map((item) => {
                const count = clientsOn(item.id);
                return (
                  <tr key={item.id} className={`${rowLine} align-top`}>
                    <td className="px-5 py-3">
                      <p className={`font-semibold ${ink}`}>{item.name}</p>
                      <p className={`text-xs ${muted}`}>
                        {count} client{count === 1 ? "" : "s"}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p>{formatMoney(item.monthlyPrice)} monthly</p>
                      <p className={muted}>{formatMoney(item.yearlyPrice)} yearly</p>
                    </td>
                    <td className="px-3 py-3">{item.trialDays === 0 ? "None" : `${item.trialDays} days`}</td>
                    <td className="px-3 py-3">
                      <p>
                        {item.modules.length === allPackageModules.length ? "All modules" : `${item.modules.length} of ${allPackageModules.length} modules`}
                      </p>
                      <p className={muted}>{limitLabel(item)}</p>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          set({ creating: false, editingId: editingId === item.id ? null : item.id });
                        }}
                      >
                        {editingId === item.id ? "Close" : "Edit"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {formOpen ? (
        <div ref={formRef} className="border-t border-[#eef0f6] px-5 py-5 dark:border-white/10">
          <h3 className={`font-semibold ${ink}`}>{editing ? `Edit ${editing.name}` : "Create package"}</h3>
          <p className={`mt-1 mb-4 text-sm ${muted}`}>
            {editing ? "Clients on this package get the change the next time they open a page." : "A client can only open the modules you leave on."}
          </p>
          <PackageForm
            key={editing?.id ?? "new"}
            pack={editing}
            onSaved={(saved) => {
              const exists = desk.packages.some((row) => row.id === saved.id);
              onDesk({
                ...desk,
                packages: exists ? desk.packages.map((row) => (row.id === saved.id ? saved : row)) : [saved, ...desk.packages],
                clients: desk.clients.map((client) => (client.packageId === saved.id ? { ...client, packageName: saved.name } : client)),
                payments: desk.payments.map((payment) => {
                  const client = desk.clients.find((row) => row.id === payment.tenantId);
                  return client?.packageId === saved.id ? { ...payment, packageName: saved.name } : payment;
                }),
              });
              set({ creating: false, editingId: null });
            }}
          />
        </div>
      ) : null}
    </section>
  );
}

function PackageForm({ pack, onSaved }: { pack: PackageRow | null; onSaved: (saved: PackageRow) => void }) {
  const [{ error, pending, modules }, set] = usePageStore(() => ({
    error: null as string | null,
    pending: false,
    modules: (pack?.modules ?? allPackageModules) as string[],
  }));

  function toggle(id: string) {
    set(({ modules: current }) => ({ modules: current.includes(id) ? current.filter((item) => item !== id) : [...current, id] }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    set({ pending: true, error: null });
    let response: Response;
    try {
      response = await fetch(pack ? `/api/admin/packages/${pack.id}` : "/api/admin/packages", {
        method: pack ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(form.get("name") ?? "").trim(),
          monthlyPrice: Number(form.get("monthlyPrice")),
          yearlyPrice: Number(form.get("yearlyPrice")),
          trialDays: Number(form.get("trialDays")),
          modules,
          maxProducts: String(form.get("maxProducts") ?? "").trim() || null,
          maxWarehouses: String(form.get("maxWarehouses") ?? "").trim() || null,
        }),
      });
    } catch {
      set({ error: "Cannot reach the server. The connection failed.", pending: false });
      return;
    }
    const body = (await response.json().catch(() => ({}))) as { message?: string; package?: PackageRow };
    if (!response.ok || !body.package) {
      set({ error: body.message || (pack ? "Could not save the package." : "Could not create the package."), pending: false });
      return;
    }
    set({ pending: false });
    onSaved(body.package);
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 md:grid-cols-2">
      <label className="block text-sm text-zinc-600 md:col-span-2">
        Package name
        <Input name="name" required minLength={2} defaultValue={pack?.name} className="mt-1.5 h-10" placeholder="Starter" />
      </label>
      <label className="block text-sm text-zinc-600">
        Monthly price
        <Input name="monthlyPrice" type="number" required min={0} step="0.01" defaultValue={pack?.monthlyPrice} className="mt-1.5 h-10" placeholder="0.00" />
      </label>
      <label className="block text-sm text-zinc-600">
        Yearly price
        <Input name="yearlyPrice" type="number" required min={0} step="0.01" defaultValue={pack?.yearlyPrice} className="mt-1.5 h-10" placeholder="0.00" />
      </label>
      <label className="block text-sm text-zinc-600">
        Free trial days
        <Input name="trialDays" type="number" required min={0} max={365} step={1} defaultValue={pack?.trialDays ?? 14} className="mt-1.5 h-10" />
      </label>
      <p className="text-sm text-zinc-400 md:self-end">Use 0 when the client should pay before the stock opens.</p>
      <label className="block text-sm text-zinc-600">
        Products allowed
        <Input name="maxProducts" type="number" min={1} step={1} defaultValue={pack?.maxProducts ?? ""} className="mt-1.5 h-10" placeholder="No limit" />
      </label>
      <label className="block text-sm text-zinc-600">
        Warehouses allowed
        <Input name="maxWarehouses" type="number" min={1} step={1} defaultValue={pack?.maxWarehouses ?? ""} className="mt-1.5 h-10" placeholder="No limit" />
      </label>
      <fieldset className="md:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <legend className="text-sm text-zinc-600">
            Modules <span className="text-zinc-400">· {modules.length} of {allPackageModules.length} on</span>
          </legend>
          <div className="flex gap-3 text-sm">
            <button type="button" className="hover:underline" style={{ color: brandBlue }} onClick={() => set({ modules: allPackageModules })}>
              Turn all on
            </button>
            <button type="button" className={`${muted} hover:underline`} onClick={() => set({ modules: [] })}>
              Turn all off
            </button>
          </div>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {packageModules.map((item) => {
            const on = modules.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => toggle(item.id)}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                  on
                    ? "border-[color-mix(in_srgb,var(--theme)_35%,transparent)] bg-[color-mix(in_srgb,var(--theme)_8%,transparent)] text-zinc-900 dark:text-zinc-100"
                    : "border-[#e7eaf3] bg-white text-zinc-500 dark:border-white/10 dark:bg-transparent dark:text-zinc-400"
                }`}
              >
                <span className="font-medium">{item.label}</span>
                <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${on ? "bg-[var(--theme)]" : "bg-zinc-300 dark:bg-zinc-600"}`}>
                  <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left] ${on ? "left-[18px]" : "left-0.5"}`} />
                </span>
              </button>
            );
          })}
        </div>
        <p className={`mt-2 text-sm ${muted}`}>Dashboard and settings are always on. A module that is off is hidden and blocked on the web and the mobile app.</p>
      </fieldset>
      {error ? (
        <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-600 md:col-span-2 dark:text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
      <div className="md:col-span-2">
        <Button type="submit" disabled={pending} className="h-10 text-white" style={{ background: brandBlue }}>
          {pending ? "Saving…" : pack ? "Save package" : "Create package"}
        </Button>
      </div>
    </form>
  );
}

function PaymentsView({ desk, onDesk }: { desk: DeskData; onDesk: (desk: DeskData) => void }) {
  const [{ pendingId, error }, set] = usePageStore(() => ({
    pendingId: null as string | null,
    error: null as string | null,
  }));

  async function markPaid(payment: PaymentRow) {
    set({ pendingId: payment.id, error: null });
    let response: Response;
    try {
      response = await fetch(`/api/admin/payments/${payment.id}`, { method: "PATCH" });
    } catch {
      set({ error: "Cannot reach the server.", pendingId: null });
      return;
    }
    const body = (await response.json().catch(() => ({}))) as { message?: string; payment?: PaymentRow };
    const saved = body.payment;
    if (!response.ok || !saved) {
      set({ error: body.message || "Could not record the payment.", pendingId: null });
      return;
    }
    onDesk({
      ...desk,
      payments: desk.payments.map((row) => (row.id === saved.id ? saved : row)),
      clients: desk.clients.map((client) =>
        client.id === saved.tenantId ? { ...client, billingStatus: "paid", amount: saved.amount, cycle: saved.cycle, expiresAt: saved.expiresAt } : client,
      ),
    });
    set({ pendingId: null });
  }

  return (
    <section className={`mx-auto max-w-5xl ${panel}`}>
      <div className={panelHead}>
        <h2 className={`font-semibold ${ink}`}>Client payments</h2>
        <p className={`text-sm ${muted}`}>
          Recording a payment keeps the stock open for one more month or year. After the expiry date the client cannot work until you record the next one.
        </p>
      </div>
      {error ? <p className="px-5 pt-4 text-sm text-rose-600 dark:text-rose-300">{error}</p> : null}
      {desk.payments.length === 0 ? (
        <p className={`px-5 py-8 text-sm ${muted}`}>Payments appear after a client selects a package.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className={`text-xs uppercase tracking-wide ${muted}`}>
              <tr>
                <th className="px-5 py-3 font-semibold">Client</th>
                <th className="px-3 py-3 font-semibold">Package</th>
                <th className="px-3 py-3 font-semibold">Amount</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Expires</th>
                <th className="px-5 py-3 font-semibold"> </th>
              </tr>
            </thead>
            <tbody>
              {desk.payments.map((payment) => {
                const expired = hasExpired(payment.expiresAt);
                const canRecord = payment.status !== "paid" || payment.amount > 0 || Boolean(payment.expiresAt);
                const tone = payment.status === "paid" ? "good" : payment.status === "due" || expired ? "bad" : payment.status === "trial" ? "warn" : "neutral";
                return (
                  <tr key={payment.id} className={rowLine}>
                    <td className="px-5 py-3">
                      <p className={`font-semibold ${ink}`}>{payment.clientName}</p>
                      <p className={muted}>{payment.slug}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p>{payment.packageName}</p>
                      <p className={muted}>{payment.cycle}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p>{formatMoney(payment.amount)}</p>
                      {payment.status === "trial" && payment.trialEndsAt ? <p className={`text-xs ${muted}`}>Trial until {formatWhen(payment.trialEndsAt)}</p> : null}
                      {payment.paidAt ? <p className={`text-xs ${muted}`}>Paid {formatWhen(payment.paidAt)}</p> : null}
                    </td>
                    <td className="px-3 py-3">
                      <StatusPill tone={tone}>{payment.status}</StatusPill>
                    </td>
                    <td className="px-3 py-3">
                      {payment.expiresAt ? (
                        <>
                          <p className={expired ? "font-semibold text-rose-600 dark:text-rose-300" : undefined}>{formatWhen(payment.expiresAt)}</p>
                          {expired ? <p className="text-xs text-rose-600 dark:text-rose-300">Expired</p> : null}
                        </>
                      ) : (
                        <p className={muted}>No expiry</p>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {canRecord ? (
                        <Button type="button" variant="outline" size="sm" disabled={pendingId === payment.id} onClick={() => void markPaid(payment)}>
                          {pendingId === payment.id ? "Saving…" : payment.status === "paid" ? "Renew" : "Mark paid"}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
