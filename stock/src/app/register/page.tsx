"use client";

import { BrandMark } from "@/components/brand-mark";
import { CreateStockForm } from "@/components/create-stock-form";
import { LanguageToggle } from "@/components/language-toggle";
import { useAppearance } from "@/lib/appearance";

export default function RegisterPage() {
  const { t } = useAppearance();
  return (
    <main className="auth-page">
      <section className="rise w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-[0_30px_70px_-40px_rgba(15,23,42,0.45)] sm:p-8">
        <div className="mb-6 flex items-start justify-between gap-3">
          <a href="/" aria-label={t("home")}>
            <BrandMark className="size-11" />
          </a>
          <LanguageToggle />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("landFormTitle")}</h1>
        <p className="mt-1.5 mb-6 text-sm text-muted-foreground">{t("landFormText")}</p>
        <CreateStockForm />
      </section>
    </main>
  );
}
