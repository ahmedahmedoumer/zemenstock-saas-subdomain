"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { PublicPage } from "@/components/public-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppearance } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { supportEmail } from "@/lib/support";
import { usePageStore } from "@/lib/use-page-store";

type Stock = { slug: string; name: string };
type Summary = { email: string; owned: Stock[]; joined: Stock[] };

const card = "rounded-3xl border border-border bg-card p-6 sm:p-8";
const field = "block text-sm font-medium text-foreground";

async function read(response: Response) {
  const body = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok) throw new Error([body.message].flat().filter(Boolean).join(", ") || String(response.status));
  return body;
}

export function DeleteAccount() {
  const { t } = useAppearance();
  const { data: session, isPending } = authClient.useSession();
  const [{ done }, set] = usePageStore(() => ({ done: false }));

  if (done) {
    return (
      <PublicPage title={t("delDone")}>
        <p>{t("delDoneText")}</p>
      </PublicPage>
    );
  }

  return (
    <PublicPage title={t("deleteAccount")} note={t("delLead")}>
      <section>
        <h2 className="text-lg font-semibold">{t("delOwnerTitle")}</h2>
        <p className="mt-1.5 text-muted-foreground">{t("delOwnerText")}</p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">{t("delStaffTitle")}</h2>
        <p className="mt-1.5 text-muted-foreground">{t("delStaffText")}</p>
      </section>
      <p>
        {t("delBackupsText")} {t("delExportText")}
      </p>
      <section className={card}>
        {isPending ? null : session ? <Confirm email={session.user.email} onDone={() => set({ done: true })} /> : <SignIn />}
      </section>
      <p className="text-sm text-muted-foreground">
        {t("delHelp").split("{email}")[0]}
        <a href={`mailto:${supportEmail}`} className="text-[var(--theme)] hover:underline">
          {supportEmail}
        </a>
        {t("delHelp").split("{email}")[1]}
      </p>
    </PublicPage>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-600" role="alert">
      {text}
    </p>
  );
}

function SignIn() {
  const { t } = useAppearance();
  const signIn = useMutation({
    mutationFn: async (input: { email: string; password: string }) => {
      const result = await authClient.signIn.email(input);
      if (!result.error) return;
      if (result.error.code === "ACCOUNT_DISABLED") throw new Error(t("accountIsDisabled"));
      throw new Error(result.error.status === 401 ? t("incorrectCredentials") : result.error.message || t("couldNotSignIn"));
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    signIn.mutate({ email: String(form.get("email") ?? "").trim(), password: String(form.get("password") ?? "") });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h2 className="text-lg font-semibold">{t("delSignIn")}</h2>
      <label className={field}>
        {t("email")}
        <Input name="email" type="email" required autoComplete="email" className="mt-1.5 h-11" />
      </label>
      <label className={field}>
        {t("password")}
        <Input name="password" type="password" required autoComplete="current-password" className="mt-1.5 h-11" />
      </label>
      {signIn.error ? <Problem text={signIn.error.message} /> : null}
      <Button type="submit" variant="brand" className="h-11 w-full" disabled={signIn.isPending}>
        {signIn.isPending ? t("pleaseWait") : t("signIn")}
      </Button>
    </form>
  );
}

function Confirm({ email, onDone }: { email: string; onDone: () => void }) {
  const { t } = useAppearance();
  const client = useQueryClient();
  const summary = useQuery({
    queryKey: ["account", email],
    queryFn: async () => (await read(await fetch("/api/account"))) as unknown as Summary,
    retry: false,
  });
  const remove = useMutation({
    mutationFn: async (input: { name: string; password: string }) => {
      const owned = summary.data?.owned ?? [];
      if (owned[0] && input.name.trim().toLowerCase() !== owned[0].name.trim().toLowerCase()) throw new Error(t("delNameWrong"));
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: input.password, stocks: owned.map((stock) => stock.slug) }),
      });
      if (response.status === 409) void summary.refetch();
      await read(response);
    },
    onSuccess: async () => {
      onDone();
      // The session is gone already. This only clears the browser's cookie.
      await authClient.signOut().catch(() => undefined);
      client.clear();
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    remove.mutate({ name: String(form.get("name") ?? ""), password: String(form.get("password") ?? "") });
  }

  const other = (
    <button type="button" onClick={() => void authClient.signOut()} className="text-sm text-[var(--theme)] hover:underline">
      {t("delOtherAccount")}
    </button>
  );
  const heading = <p className="text-sm text-muted-foreground">{t("delSignedInAs").replace("{email}", email)}</p>;

  if (!summary.data) {
    return (
      <div className="space-y-4">
        {heading}
        {summary.error ? <Problem text={summary.error.message} /> : <p>{t("pleaseWait")}</p>}
        {other}
      </div>
    );
  }

  const { owned, joined } = summary.data;
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {heading}
      {owned.length ? <Stocks title={t("delWillDelete")} stocks={owned} danger /> : null}
      {joined.length ? <Stocks title={t("delWillLeave")} stocks={joined} /> : null}
      {owned[0] ? (
        <label className={field}>
          {t("delTypeName").replace("{name}", owned[0].name)}
          <Input name="name" required autoComplete="off" className="mt-1.5 h-11" />
        </label>
      ) : null}
      <label className={field}>
        {t("delPassword")}
        <Input name="password" type="password" required autoComplete="current-password" className="mt-1.5 h-11" />
      </label>
      {remove.error ? <Problem text={remove.error.message} /> : null}
      <Button type="submit" disabled={remove.isPending} className="h-11 w-full bg-rose-600 text-white hover:bg-rose-700">
        {remove.isPending ? t("delWorking") : t("delButton")}
      </Button>
      {other}
    </form>
  );
}

function Stocks({ title, stocks, danger }: { title: string; stocks: Stock[]; danger?: boolean }) {
  return (
    <div className={`rounded-xl px-4 py-3 text-sm ${danger ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" : "bg-muted"}`}>
      <p className="font-semibold">{title}</p>
      <ul className="mt-1 list-disc pl-5">
        {stocks.map((stock) => (
          <li key={stock.slug}>{stock.name}</li>
        ))}
      </ul>
    </div>
  );
}
