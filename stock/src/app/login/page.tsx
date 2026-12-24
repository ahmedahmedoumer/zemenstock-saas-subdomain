"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAppearance } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { scopeTelegramHref } from "@/lib/telegram";
import { apexOrigin, defaultTenantSlug, slugFromHost, stockOrigin, stockRootDomain } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function safeNext(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/login")) {
    return "/";
  }
  return value;
}

const seededEmail = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_ADMIN_EMAIL || "admin@zemenstock.local" : "";
const seededPassword = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_ADMIN_PASSWORD || "ZemenAdmin123" : "";

function signInMessage(
  t: (key: string) => string,
  error: { message?: string; status?: number; code?: string | undefined },
  showSeededAccount: boolean,
) {
  if (error.status === 401 || error.code === "INVALID_EMAIL_OR_PASSWORD") {
    return showSeededAccount ? t("seededLoginHint") : t("incorrectCredentials");
  }
  return error.message || t("couldNotSignIn");
}

function LoginForm() {
  const { t } = useAppearance();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [hostStock, setHostStock] = useState<string | null>(null);
  const [checkedHost, setCheckedHost] = useState(false);
  const showSeededAccount = process.env.NODE_ENV === "development" && hostStock === defaultTenantSlug();
  const presetEmail = searchParams.get("email") || (showSeededAccount ? seededEmail : undefined);
  const originalStock = stockOrigin(defaultTenantSlug());
  const createStockUrl = apexOrigin() ? `${apexOrigin()}/#create` : "/#create";

  useEffect(() => {
    const fromHost = slugFromHost(window.location.host, stockRootDomain());
    setHostStock(fromHost);
    setCheckedHost(true);
    if (!fromHost) window.location.replace("/login");
  }, []);

  useEffect(() => {
    if (sessionPending || !session || !hostStock) return;
    const wanted = searchParams.get("email")?.trim().toLowerCase();
    const current = session.user.email?.trim().toLowerCase();
    if (wanted && current && wanted !== current) return;
    router.replace(scopeTelegramHref(next));
  }, [session, sessionPending, hostStock, next, router, searchParams]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    if (!hostStock) {
      window.location.replace("/login");
      return;
    }
    const password = String(form.get("password") ?? "");
    setPending(true);
    setError(null);

    const result = await authClient.signIn.email({ email, password });
    if (result.error) {
      setError(signInMessage(t, result.error, showSeededAccount));
      setPending(false);
      return;
    }

    router.replace(scopeTelegramHref(next));
    router.refresh();
  }

  if (!checkedHost || !hostStock) return <main className="min-h-screen bg-[#f4f6fb]" />;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f6fb] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-[#eef0f6] bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--theme)] text-white">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
              <path d="M12 3l2.2 6.2L21 12l-6.8 2.8L12 21l-2.2-6.2L3 12l6.8-2.8L12 3z" />
            </svg>
          </span>
          <div>
            <h1 className="text-xl font-semibold text-zinc-800">{t("signIn")}</h1>
            <p className="text-sm text-zinc-400">{hostStock}</p>
          </div>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block text-sm text-zinc-600">
            {t("email")}
            <Input name="email" type="email" required autoComplete="email" defaultValue={presetEmail} className="mt-1.5 h-10" />
          </label>
          <label className="block text-sm text-zinc-600">
            {t("password")}
            <Input
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="current-password"
              defaultValue={showSeededAccount && !searchParams.get("email") ? seededPassword : undefined}
              className="mt-1.5 h-10"
            />
          </label>
          {error ? (
            <p className="rounded-xl bg-[#fff6f6] px-3 py-2 text-sm text-[#ef5350]" role="alert">
              {error}
            </p>
          ) : null}
          <Button
            type="submit"
            disabled={pending}
            className="h-10 w-full bg-[var(--theme)] text-white hover:bg-[color-mix(in_srgb,var(--theme)_85%,black)]"
          >
            {pending ? t("pleaseWait") : t("signIn")}
          </Button>
        </form>
        <a href={createStockUrl} className="mt-4 inline-block text-sm text-[var(--theme)] hover:underline">
          {t("createBusinessStock")}
        </a>
        {showSeededAccount ? (
          <div className="mt-5 rounded-xl border border-[#e6e2ff] bg-[color-mix(in_srgb,var(--theme)_8%,white)] px-4 py-3 text-sm text-zinc-700">
            <p className="font-medium text-[#5b4ad6]">{t("seededLogin")}</p>
            <p className="mt-2">
              {t("email")} <span className="font-medium text-zinc-900">{seededEmail}</span>
            </p>
            <p>
              {t("password")} <span className="font-medium text-zinc-900">{seededPassword}</span>
            </p>
            <p className="mt-2 text-xs text-zinc-500">
              {originalStock ? (
                <a href={originalStock} className="text-[var(--theme)] hover:underline">
                  {originalStock.replace(/^https?:\/\//, "")}
                </a>
              ) : (
                t("originalStockHint")
              )}
            </p>
          </div>
        ) : null}
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#f4f6fb]" />}>
      <LoginForm />
    </Suspense>
  );
}
