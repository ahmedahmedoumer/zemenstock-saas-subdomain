"use client";

import { ArrowRight, BarChart3, Boxes, Check, Languages, MonitorSmartphone, ScanLine, Users, Warehouse } from "lucide-react";
import { type FormEvent } from "react";
import { BrandMark } from "@/components/brand-mark";
import { CreateStockForm } from "@/components/create-stock-form";
import { LanguageToggle } from "@/components/language-toggle";
import { useAppearance } from "@/lib/appearance";
import { slugError, slugifyStockName, stockOrigin } from "@/lib/tenant";
import { usePageStore } from "@/lib/use-page-store";

const features = [
  { icon: Boxes, title: "landF1Title", text: "landF1Text" },
  { icon: ScanLine, title: "landF2Title", text: "landF2Text" },
  { icon: Warehouse, title: "landF3Title", text: "landF3Text" },
  { icon: BarChart3, title: "landF4Title", text: "landF4Text" },
  { icon: Users, title: "landF5Title", text: "landF5Text" },
  { icon: Languages, title: "landF6Title", text: "landF6Text" },
];

const steps = [
  { title: "landS1Title", text: "landS1Text" },
  { title: "landS2Title", text: "landS2Text" },
  { title: "landS3Title", text: "landS3Text" },
];

const primary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[color-mix(in_srgb,var(--theme)_86%,black)] active:translate-y-px";

export function LandingSite() {
  const { t } = useAppearance();
  return (
    <div className="landing h-dvh overflow-x-hidden overflow-y-auto bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-5">
          <a href="#top" className="flex items-center gap-2.5 text-base font-bold">
            <BrandMark /> <span className="max-[400px]:sr-only">Zemen Stock</span>
          </a>
          <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            {[
              ["#features", "landMenuFeatures"],
              ["#devices", "landMenuDevices"],
              ["#how", "landMenuHow"],
            ].map(([href, key]) => (
              <a key={href} href={href} className="transition-colors hover:text-foreground">
                {t(key)}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <LanguageToggle />
            <a href="#open" className="hidden rounded-xl px-3 py-2 text-sm font-semibold transition-colors hover:text-[var(--theme)] sm:inline-block">
              {t("landOpen")}
            </a>
            <a href="#create" className={`${primary} hidden px-4 py-2 min-[480px]:inline-flex`}>
              {t("landCreate")}
            </a>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="relative">
          <div aria-hidden="true" className="landing-glow absolute inset-x-0 -top-24 h-[34rem]" />
          <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pt-14 pb-20 lg:grid-cols-[1.05fr_0.95fr] lg:pt-20">
            <div className="rise">
              <p className="text-sm font-semibold text-[var(--theme)]">{t("landEyebrow")}</p>
              <h1 className="mt-4 max-w-xl text-4xl leading-[1.12] font-extrabold tracking-tight text-balance sm:text-5xl">{t("landTitle")}</h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">{t("landLead")}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="#create" className={primary}>
                  {t("landCreate")} <ArrowRight className="size-4" />
                </a>
                <a
                  href="#open"
                  className="inline-flex items-center rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold transition hover:border-[var(--theme)] hover:text-[var(--theme)]"
                >
                  {t("landOpen")}
                </a>
              </div>
            </div>
            <DashboardPreview />
          </div>
        </section>

        <section id="features" className="scroll-mt-16 border-y border-border/70 bg-card">
          <div className="mx-auto w-full max-w-6xl px-5 py-20">
            <h2 className="max-w-lg text-3xl leading-tight font-bold tracking-tight text-balance">{t("landFeaturesTitle")}</h2>
            <div className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((feature) => (
                <article key={feature.title} className="reveal">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--theme)_12%,var(--card))] text-[var(--theme)]">
                    <feature.icon className="size-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold">{t(feature.title)}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(feature.text)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="devices" className="scroll-mt-16">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-2">
            <div className="reveal">
              <MonitorSmartphone className="size-8 text-[var(--theme)]" aria-hidden="true" />
              <h2 className="mt-4 text-3xl leading-tight font-bold tracking-tight text-balance">{t("landDevicesTitle")}</h2>
              <p className="mt-4 max-w-lg leading-relaxed text-muted-foreground">{t("landDevicesText")}</p>
              <ul className="mt-6 space-y-3 text-sm">
                {["landDevicesA", "landDevicesB", "landDevicesC"].map((key) => (
                  <li key={key} className="flex gap-3">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" /> {t(key)}
                  </li>
                ))}
              </ul>
            </div>
            <SyncPreview />
          </div>
        </section>

        <section id="how" className="scroll-mt-16 border-t border-border/70 bg-card">
          <div className="mx-auto grid w-full max-w-6xl items-start gap-12 px-5 py-20 lg:grid-cols-[1fr_27rem]">
            <div>
              <h2 className="text-3xl leading-tight font-bold tracking-tight">{t("landHowTitle")}</h2>
              <ol className="mt-8 space-y-7">
                {steps.map((step, index) => (
                  <li key={step.title} className="reveal flex gap-4">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[var(--theme)] text-sm font-bold text-[var(--theme)]">
                      {index + 1}
                    </span>
                    <span>
                      <span className="block font-semibold">{t(step.title)}</span>
                      <span className="mt-1 block max-w-md text-sm leading-relaxed text-muted-foreground">{t(step.text)}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <div id="open" className="mt-12 max-w-md scroll-mt-24 border-t border-border pt-8">
                <OpenStock />
              </div>
            </div>
            <section id="create" className="scroll-mt-24 rounded-3xl border border-border bg-background p-6 shadow-[0_24px_60px_-30px_rgba(15,23,42,0.35)] sm:p-8">
              <h2 className="text-xl font-semibold">{t("landFormTitle")}</h2>
              <p className="mt-1 mb-6 text-sm text-muted-foreground">{t("landFormText")}</p>
              <CreateStockForm />
            </section>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-8 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">Zemen Stock</span>
          <span>{t("landFooter")}</span>
          <a href="/privacy" className="ml-auto transition-colors hover:text-[var(--theme)]">
            {t("privacyPolicy")}
          </a>
          <a href="/delete-account" className="transition-colors hover:text-[var(--theme)]">
            {t("deleteAccount")}
          </a>
          <a href="/admin" className="transition-colors hover:text-[var(--theme)]">
            {t("landAdmin")}
          </a>
        </div>
      </footer>
    </div>
  );
}

/** Sign-in lives on the business address, so this only leads there. */
function OpenStock() {
  const { t } = useAppearance();
  const [{ name, error }, set] = usePageStore(() => ({
    name: "",
    error: null as string | null,
  }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const slug = slugifyStockName(name);
    const problem = slug ? slugError(slug) : t("businessNameTwoChars");
    const origin = slug && !problem ? stockOrigin(slug) : null;
    if (!origin) {
      set({ error: problem ?? t("businessNameTwoChars") });
      return;
    }
    window.location.assign(`${origin}/login`);
  }

  return (
    <form onSubmit={onSubmit}>
      <h3 className="font-semibold">{t("landOpenTitle")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("landOpenText")}</p>
      <div className="mt-4 flex gap-2">
        <input
          aria-label={t("businessName")}
          value={name}
          onChange={(event) => {
            set({ name: event.target.value, error: null });
          }}
          placeholder="Abebe Shop"
          className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 outline-none focus-visible:border-[var(--theme)] focus-visible:ring-3 focus-visible:ring-[color-mix(in_srgb,var(--theme)_25%,transparent)]"
        />
        <button type="submit" className={`${primary} h-11 py-0`}>
          {t("landOpenGo")} <ArrowRight className="size-4" />
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-rose-500">
          {error}
        </p>
      ) : null}
    </form>
  );
}

const week = [38, 52, 44, 67, 58, 81, 73];

function DashboardPreview() {
  const { t } = useAppearance();
  return (
    <figure className="rise rise-late">
      <div className="rounded-3xl border border-border bg-card p-4 shadow-[0_40px_80px_-40px_rgba(76,29,149,0.45)] sm:p-6" aria-hidden="true">
        <div className="grid grid-cols-2 gap-3">
          {[
            ["landDemoToday", "18,450"],
            ["landDemoStock", "1,284"],
          ].map(([key, value]) => (
            <div key={key} className="rounded-2xl bg-muted/70 p-4">
              <p className="text-xs text-muted-foreground">{t(key)}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 rounded-2xl border border-border p-4">
          <p className="text-xs text-muted-foreground">{t("landDemoWeek")}</p>
          <div className="mt-3 flex h-28 items-end gap-2.5">
            {week.map((height, index) => (
              <span
                key={index}
                className="grow-bar flex-1 rounded-md bg-[var(--theme)]"
                style={{ height: `${height}%`, opacity: index === 5 ? 1 : 0.35, animationDelay: `${300 + index * 60}ms` }}
              />
            ))}
          </div>
        </div>
        <p className="mt-4 mb-1 text-xs font-semibold text-muted-foreground">{t("landDemoLow")}</p>
        {[
          ["landDemoSugar", 4],
          ["landDemoOil", 2],
          ["landDemoCoffee", 6],
        ].map(([key, qty]) => (
          <div key={key} className="flex items-center justify-between border-b border-border/70 py-2.5 text-sm last:border-0 last:pb-0">
            <span>{t(String(key))}</span>
            <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              {t("landDemoLeft").replace("{qty}", String(qty))}
            </span>
          </div>
        ))}
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted-foreground">{t("landDemo")}</figcaption>
    </figure>
  );
}

function SyncPreview() {
  const { t } = useAppearance();
  const rows = [
    ["movementSale", "SL-1042", true],
    ["movementPurchase", "PR-0317", true],
    ["movementAdjustment", "AD-0088", false],
  ] as const;
  return (
    <div aria-hidden="true" className="reveal rounded-3xl border border-border bg-card p-3 shadow-[0_30px_60px_-40px_rgba(15,23,42,0.5)]">
      <div className="flex gap-1.5 px-2 pt-1 pb-3">
        {[0, 1, 2].map((dot) => (
          <span key={dot} className="size-2.5 rounded-full bg-muted-foreground/25" />
        ))}
      </div>
      <div className="space-y-2">
        {rows.map(([key, reference, sent]) => (
          <div key={reference} className="flex items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3.5 text-sm">
            <span className="font-medium">{t(key)}</span>
            <span className="text-muted-foreground tabular-nums">{reference}</span>
            <span className={`ml-auto flex items-center gap-2 text-xs font-medium ${sent ? "text-emerald-600" : "text-amber-600"}`}>
              <span className={`size-2 rounded-full ${sent ? "bg-emerald-500" : "animate-pulse bg-amber-500"}`} />
              {t(sent ? "landSent" : "landQueued")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
