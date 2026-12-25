"use client";

import { FormEvent, useEffect } from "react";
import { useAppearance } from "@/lib/appearance";
import { slugError, slugifyStockName, stockOrigin } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePageStore } from "@/lib/use-page-store";

type Availability = {
  slug?: string | null;
  available?: boolean | null;
  url?: string | null;
  message?: string | null;
};

function fullAddress(slug: string, availability: Availability | null) {
  if (availability?.slug === slug && availability.url) return availability.url;
  return stockOrigin(slug) || slug;
}

export function CreateStockForm() {
  const { t } = useAppearance();
  const [{ stockName, error, pending, availability, checking }, set] = usePageStore(() => ({
    stockName: "",
    error: null as string | null,
    pending: false,
    availability: null as Availability | null,
    checking: false,
  }));

  const slug = slugifyStockName(stockName);
  const nameProblem = stockName.trim()
    ? !slug
      ? t("businessNameTwoChars")
      : slugError(slug)
    : null;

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
        .then(async (response) => {
          const body = (await response.json().catch(() => ({}))) as Availability;
          set({ availability: body });
        })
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
    if (nameProblem || taken) {
      set({ error: nameProblem || t("subdomainTaken") });
      return;
    }

    const form = new FormData(event.currentTarget);
    const phone = String(form.get("phone") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const ownerEmail = String(form.get("ownerEmail") ?? "").trim();
    const password = String(form.get("password") ?? "");
    set({ pending: true, error: null });

    let response: Response;
    try {
      response = await fetch("/api/tenants/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stockName, phone, email, ownerEmail, password }),
      });
    } catch {
      set({ error: t("cannotReachServer"), pending: false });
      return;
    }

    const body = (await response.json().catch(() => ({}))) as { message?: string; slug?: string; url?: string | null };
    if (!response.ok || !body.slug) {
      set({ error: body.message || t("couldNotCreateStock"), pending: false });
      return;
    }

    const url = body.url || stockOrigin(body.slug);
    if (!url) {
      set({ error: t("stockCreatedNoDomain"), pending: false });
      return;
    }
    window.location.assign(`${url}/login?email=${encodeURIComponent(ownerEmail || email)}`);
  }

  const current = availability?.slug === slug ? availability : null;
  const taken = current?.available === false;
  const free = current?.available === true;
  const address = slug && !nameProblem ? fullAddress(slug, availability) : null;

  const statusMessage = nameProblem
    ? nameProblem
    : !slug
      ? t("nameUniqueAddress")
      : checking
        ? t("subdomainChecking")
        : taken
          ? t("subdomainTaken")
          : free
            ? t("subdomainAvailable")
            : t("nameUniqueAddress");

  const statusTone = taken || nameProblem ? "taken" : free ? "free" : "idle";

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block text-sm font-medium text-foreground">
        {t("businessName")}
        <Input
          name="stockName"
          required
          minLength={2}
          autoComplete="organization"
          value={stockName}
          onChange={(event) => set({ stockName: event.target.value })}
          className="mt-1.5 h-11"
          placeholder="Abebe Shop"
        />
      </label>
      <div
        className={`rounded-xl px-3 py-2 text-sm ${
          statusTone === "taken"
            ? "bg-rose-500/10 text-rose-600"
            : statusTone === "free"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "bg-muted text-muted-foreground"
        }`}
      >
        {address ? <p className="break-all font-semibold">{address}</p> : null}
        <p className={address ? "mt-1" : undefined}>{statusMessage}</p>
      </div>
      <label className="block text-sm font-medium text-foreground">
        {t("phoneNumber")}
        <Input name="phone" type="tel" required autoComplete="tel" className="mt-1.5 h-11" placeholder="+2519…" />
      </label>
      <label className="block text-sm font-medium text-foreground">
        {t("businessEmail")}
        <Input name="email" type="email" required autoComplete="email" className="mt-1.5 h-11" />
      </label>
      <label className="block text-sm font-medium text-foreground">
        {t("ownerEmail")}
        <Input
          name="ownerEmail"
          type="email"
          required
          autoComplete="username"
          className="mt-1.5 h-11"
          placeholder={t("ownerEmailSignInHint")}
        />
      </label>
      <label className="block text-sm font-medium text-foreground">
        {t("password")}
        <Input name="password" type="password" required minLength={8} autoComplete="new-password" className="mt-1.5 h-11" />
      </label>
      {error ? (
        <p className="rounded-xl bg-[#fff6f6] px-3 py-2 text-sm text-[#ef5350]" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        type="submit"
        disabled={pending || Boolean(nameProblem) || taken || checking}
        className="h-11 w-full bg-[var(--theme)] text-white hover:bg-[color-mix(in_srgb,var(--theme)_85%,black)]"
      >
        {pending ? t("creatingStock") : t("createStock")}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        <a href="/privacy" className="hover:text-foreground hover:underline">
          {t("privacyPolicy")}
        </a>
      </p>
    </form>
  );
}
