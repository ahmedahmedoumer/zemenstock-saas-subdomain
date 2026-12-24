"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAppearance } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { scopeTelegramHref } from "@/lib/telegram";
import { apexOrigin, defaultTenantSlug, slugFromHost, stockOrigin, stockRootDomain } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandMark } from "@/components/brand-mark";
import { LanguageToggle } from "@/components/language-toggle";
import { Eye, EyeOff } from "lucide-react";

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
  if (error.code === "ACCOUNT_DISABLED") return t("accountIsDisabled");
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
  const [error, setError] = useState<string | null>(() => (searchParams.get("off") ? t("accountIsDisabled") : null));
  const [pending, setPending] = useState(false);
  const [visible, setVisible] = useState(false);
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

  if (!checkedHost || !hostStock) return <main className="auth-page" />;

  return (
    <main className="auth-page">
      <section className="rise w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-[0_30px_70px_-40px_rgba(15,23,42,0.45)] sm:p-8">
        <div className="mb-7 flex items-start justify-between gap-3">
          <div>
            <BrandMark className="size-11" />
            <h1 className="mt-5 text-2xl font-bold tracking-tight text-foreground">{t("loginWelcome")}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{t("loginLead").replace("{stock}", hostStock)}</p>
          </div>
          <LanguageToggle />
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block text-sm font-medium text-foreground">
            {t("email")}
            <Input name="email" type="email" required autoComplete="email" defaultValue={presetEmail} className="mt-1.5 h-11" />
          </label>
          <label className="block text-sm font-medium text-foreground">
            {t("password")}
            <span className="relative mt-1.5 block">
              <Input
                name="password"
                type={visible ? "text" : "password"}
                required
                minLength={8}
                autoComplete="current-password"
                defaultValue={showSeededAccount && !searchParams.get("email") ? seededPassword : undefined}
                className="h-11 pr-11"
              />
              <button
                type="button"
                aria-label={t(visible ? "hidePassword" : "showPassword")}
                onClick={() => setVisible(!visible)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
              >
                {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
          </label>
          {error ? (
            <p className="rounded-xl bg-[#fff6f6] px-3 py-2 text-sm text-[#ef5350]" role="alert">
              {error}
            </p>
          ) : null}
          <Button
            type="submit"
            disabled={pending}
            className="h-11 w-full bg-[var(--theme)] text-white hover:bg-[color-mix(in_srgb,var(--theme)_85%,black)]"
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
    <Suspense fallback={<main className="auth-page" />}>
      <LoginForm />
    </Suspense>
  );
}
