"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { AppAlerts } from "@/components/app-alerts";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PageGuard, useAccess } from "@/lib/access";
import { ResponsiveTables } from "@/components/responsive-tables";
import { SectionTree } from "@/components/section-tree";
import { useAppearance } from "@/lib/appearance";
import { pushAlert } from "@/lib/alerts";
import { authClient } from "@/lib/auth-client";
import { navLabel } from "@/lib/i18n";
import { scopeTelegramHref } from "@/lib/telegram";
import { isNavActive, mobileTabs, visiblePrimaryNav, type NavItem } from "@/lib/navigation";
import { childNav } from "@/lib/section-nav";
import { money } from "@/lib/api";
import { useAdjustments, useProductions, useProducts, usePurchases, useSales, useTransfers } from "@/lib/queries";
import type { SystemSettings } from "@/lib/preferences";

type BoundaryProps = { children: ReactNode; fallback: ReactNode };
type BoundaryState = { error: Error | null };

class ContentBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    pushAlert("error", error.message || "Something went wrong");
  }

  render() {
    if (this.state.error) return this.props.fallback;
    return this.props.children;
  }
}

export function Renderer({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const access = useAccess();
  const { settings, language, sidebarOpen, setSidebarOpen, strings, t } = useAppearance();
  const visibleNav = visiblePrimaryNav().filter((item) => access.canOpenAny(item.modules));
  const [attempt, setAttempt] = useState(0);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const hoveredItem = visibleNav.find((item) => item.href === hoveredNav);
  const hoveredChildren = hoveredItem ? childNav(hoveredItem.href) : undefined;

  useEffect(() => setHydrated(true), []);
  if (!hydrated) {
    return (
      <div className="flex h-screen items-center justify-center bg-background" suppressHydrationWarning>
        <p className="text-sm text-zinc-400" suppressHydrationWarning>
          Loading...
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <NavigationProgress />
      <AppAlerts />
      <div
        className={`${sidebarOpen ? "md:block" : ""} relative z-30 hidden h-full w-[148px] shrink-0`}
        onMouseLeave={() => setHoveredNav(null)}
      >
      <aside
        className="flex h-full w-full flex-col border-r border-[#e8e8e8] dark:border-white/10"
        style={{ backgroundColor: "var(--sidebar-bg)", color: "var(--sidebar-text)" }}
      >
        <div className="flex h-16 shrink-0 items-center justify-center border-b border-[#e8e8e8] px-3 dark:border-white/10">
          <BrandLogo settings={settings} label={t("home")} />
        </div>
        <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          {visibleNav.map((item) => {
            const active = isNavActive(item.href, pathname);
            const children = childNav(item.href);
            const open = hoveredNav === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-expanded={children ? open : undefined}
                onMouseEnter={() => setHoveredNav(children ? item.href : null)}
                className={`relative flex min-h-[108px] flex-col items-center justify-center gap-2.5 border-b border-black/5 border-l-4 px-2 py-4 text-center text-[13px] font-normal leading-snug transition duration-150 hover:bg-[color-mix(in_srgb,var(--theme)_16%,transparent)] hover:text-[var(--theme)] ${
                  active || open ? "border-l-[var(--theme)] bg-[color-mix(in_srgb,var(--theme)_16%,var(--sidebar-bg))] text-[var(--theme)]" : "border-l-transparent"
                }`}
              >
                <i className={`nav-icon ${item.icon}`} aria-hidden="true" />
                {navLabel(language, item.href, item.label, strings)}
                {children ? (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute right-0 bottom-0 h-0 w-0 border-b-[18px] border-l-[18px] border-b-[var(--theme)] border-l-transparent ${open ? "opacity-100" : "opacity-0"}`}
                  />
                ) : null}
              </Link>
            );
          })}
        </nav>
      </aside>
      {hoveredItem && hoveredChildren ? (
        <div className="absolute inset-y-0 left-full flex w-56 flex-col border-r border-[#e8e8e8] bg-white text-[#4a4a4a] shadow-[8px_0_24px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-[#171a22] dark:text-zinc-100">
          <div className="flex h-16 shrink-0 items-center border-b border-[#e8e8e8] px-5 text-[15px] font-semibold text-[#332e38] dark:border-white/10 dark:text-zinc-100">
            {navLabel(language, hoveredItem.href, hoveredItem.label, strings)}
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto py-2" aria-label={navLabel(language, hoveredItem.href, hoveredItem.label, strings)}>
            <Suspense fallback={null}>
              <SectionTree nodes={hoveredChildren} variant="menu" onNavigate={() => setHoveredNav(null)} />
            </Suspense>
          </nav>
        </div>
      ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-40 flex h-16 shrink-0 items-center justify-between border-b border-[#eef0f6] bg-white px-4 dark:border-white/10 dark:bg-[#12151c]">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden text-zinc-500 md:inline-flex"
              aria-label={sidebarOpen ? t("hideSidebar") : t("showSidebar")}
              onClick={() => setSidebarOpen((value) => !value)}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </Button>
            <span className={sidebarOpen ? "md:hidden" : ""}>
              <BrandLogo settings={settings} label={t("home")} />
            </span>
          </div>
          <div className="flex items-center gap-3 text-[color-mix(in_srgb,var(--theme)_45%,white)]">
            {access.canOpen("sales") ? (
              <Link
                href="/pos"
                className="rounded-full border border-[var(--theme)] px-4 py-1.5 text-sm font-semibold text-[var(--theme)] hover:bg-[color-mix(in_srgb,var(--theme)_10%,white)]"
              >
                {t("pos")}
              </Link>
            ) : null}
            <NotificationsMenu title={t("notifications")} empty={t("noNotifications")} />
            <HeaderGlyph label={t("apps")}>
              <path d="M5 5h4v4H5zM15 5h4v4h-4zM5 15h4v4H5zM15 15h4v4h-4z" />
            </HeaderGlyph>
            <FullscreenButton enterLabel={t("fullscreen")} exitLabel={t("exitFullscreen")} />
            <ThemeMenu />
            <LanguageMenu />
            <ProfileMenu />
            <span className="hidden h-8 w-8 items-center justify-center rounded-full bg-[var(--theme)] text-white sm:flex">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                <path d="M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8L12 2z" />
              </svg>
            </span>
          </div>
        </header>
        <main className="page-frame min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-24 md:p-6 md:pb-6">
          <PageGuard>
            <ResponsiveTables>
            <ContentBoundary
              key={`${pathname}:${attempt}`}
              fallback={
                <div className="rounded-lg border border-[#f3c1c1] bg-white p-6 text-zinc-700">
                  <p className="font-medium">{t("somethingWrong")}</p>
                  <p className="mt-1 text-sm text-zinc-500">{t("pageError")}</p>
                  <Button type="button" variant="brand" className="mt-4" onClick={() => setAttempt((value) => value + 1)}>
                    {t("retry")}
                  </Button>
                </div>
              }
            >
              {children}
            </ContentBoundary>
            </ResponsiveTables>
          </PageGuard>
        </main>
        <footer className="hidden shrink-0 items-center gap-3 border-t border-[#e4e6ee] bg-[#e7e9ee] px-4 py-3 text-sm text-zinc-600 md:flex dark:border-white/10 dark:bg-[#12151c] dark:text-zinc-300">
          {settings.logo ? (
            <img src={settings.logo} alt="" className="max-h-9 max-w-[120px] object-contain" />
          ) : (
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--theme)] text-white">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                <path d="M12 3l2.2 6.2L21 12l-6.8 2.8L12 21l-2.2-6.2L3 12l6.8-2.8L12 3z" />
              </svg>
            </span>
          )}
          <div>
            <p className="font-medium text-zinc-700 dark:text-zinc-100" suppressHydrationWarning>{settings.company || "ZemenStock"}</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400" suppressHydrationWarning>{settings.footer || "© 2026 Developed by ZemenStock. All rights reserved"}</p>
          </div>
        </footer>
      </div>
      {access.ready && access.inPackage("ai") ? <AssistantButton /> : null}
      <MobileTabs pathname={pathname} items={visibleNav} />
    </div>
  );
}

export function NotificationsMenu({ title, empty }: { title: string; empty: string }) {
  const { t } = useAppearance();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const access = useAccess();
  const canSales = access.canOpen("sales");
  const canPurchases = access.canOpen("purchases");
  const canTransfer = access.canOpen("transfer");
  const canAdjustment = access.canOpen("adjustment");
  const canProduction = access.canOpen("production");
  const canProducts = access.canOpen("products");
  const products = useProducts();
  // A module the package leaves out has nothing to follow up on.
  const sales = useSales(canSales);
  const purchases = usePurchases(canPurchases);
  const transfers = useTransfers(canTransfer);
  const adjustments = useAdjustments();
  const productions = useProductions(canProduction);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  type Notice = { href: string; title: string; detail: string; at: number };
  const items: Notice[] = [];
  if (canProducts) {
    for (const product of products.data ?? []) {
      const watched = product.stocks.filter((stock) => stock.tracked && stock.stockAlert != null && stock.qty <= (stock.stockAlert ?? 0));
      if (watched.length) {
        const first = watched[0];
        items.push({
          href: access.can("sales", "create")
            ? `/sales/new?product=${encodeURIComponent(product.id)}&warehouse=${encodeURIComponent(first.warehouseId)}`
            : `/products/${product.id}`,
          title: product.name,
          detail: t("warehouseStockAlert")
            .replace("{warehouse}", first.warehouseName)
            .replace("{qty}", String(first.qty))
            .replace("{alert}", String(first.stockAlert)),
          at: Date.parse(product.updatedAt) || 0,
        });
      } else if (product.stockAlert != null && !product.stocks.some((stock) => stock.stockAlert != null) && product.totalQty <= product.stockAlert) {
        items.push({
          href: access.can("sales", "create")
            ? `/sales/new?product=${encodeURIComponent(product.id)}`
            : `/products/${product.id}`,
          title: product.name,
          detail: t("stockLeftAlert").replace("{qty}", String(product.totalQty)).replace("{alert}", String(product.stockAlert)),
          at: Date.parse(product.updatedAt) || 0,
        });
      }
    }
  }
  if (canSales) {
    for (const sale of sales.data ?? []) {
      items.push({
        href: `/sales/${sale.id}`,
        title: sale.reference,
        detail: `${t("sales")} · ${sale.partyName} · ${money(sale.grandTotal)}`,
        at: Date.parse(sale.createdAt) || Date.parse(sale.date) || 0,
      });
    }
  }
  if (canPurchases) {
    for (const purchase of purchases.data ?? []) {
      items.push({
        href: `/purchases/${purchase.id}`,
        title: purchase.reference,
        detail: `${t("purchases")} · ${purchase.partyName} · ${money(purchase.grandTotal)}`,
        at: Date.parse(purchase.createdAt) || Date.parse(purchase.date) || 0,
      });
    }
  }
  if (canProduction) {
    for (const run of productions.data ?? []) {
      items.push({
        href: `/production/${run.id}`,
        title: run.reference,
        detail: `${t("production")} · ${run.productName} · ${money(run.totalCost)}`,
        at: Date.parse(run.createdAt) || 0,
      });
    }
  }
  if (canAdjustment) {
    for (const adjustment of adjustments.data ?? []) {
      items.push({
        href: `/adjustment/${adjustment.id}`,
        title: adjustment.reference,
        detail: `${t("adjustment")} · ${adjustment.warehouseName}`,
        at: Date.parse(adjustment.createdAt) || 0,
      });
    }
  }
  if (canTransfer) {
    for (const transfer of transfers.data ?? []) {
      items.push({
        href: `/transfer`,
        title: transfer.reference,
        detail: `${t("transfer")} · ${transfer.fromWarehouseName} → ${transfer.toWarehouseName} · ${transfer.status}`,
        at: Date.parse(transfer.createdAt) || 0,
      });
    }
  }
  items.sort((left, right) => right.at - left.at);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={title}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M6 16V10a6 6 0 1 1 12 0v6l1.5 2H4.5L6 16z" />
          <path d="M10 19a2 2 0 0 0 4 0" />
        </svg>
        {items.length ? (
          <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--theme)] px-1 text-[10px] font-medium text-white">
            {items.length > 9 ? "9+" : items.length}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-zinc-200 bg-white text-left text-zinc-700 shadow-lg">
          <p className="border-b border-zinc-100 px-3 py-2 text-sm font-medium">{title}</p>
          {items.length ? (
            <ul className="max-h-80 overflow-auto">
              {items.slice(0, 20).map((item, index) => (
                <li key={`${item.href}-${item.title}-${index}`}>
                  <Link href={item.href} onClick={() => setOpen(false)} className="block px-3 py-2 hover:bg-zinc-50">
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-zinc-500">{item.detail}</p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-6 text-center text-sm text-zinc-500">{empty}</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function BrandLogo({ settings, label }: { settings: SystemSettings; label: string }) {
  return (
    <Link href="/" className="flex h-12 max-w-[124px] items-center justify-center" aria-label={label}>
      {settings.logo ? (
        <img src={settings.logo} alt={settings.company || label} className="max-h-12 max-w-[124px] object-contain" />
      ) : (
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--theme)] text-white shadow-sm">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
            <path d="M12 3l2.2 6.2L21 12l-6.8 2.8L12 21l-2.2-6.2L3 12l6.8-2.8L12 3z" />
          </svg>
        </span>
      )}
    </Link>
  );
}

function MobileTabs({ pathname, items }: { pathname: string; items: NavItem[] }) {
  const { language, strings, t } = useAppearance();
  const [moreOpen, setMoreOpen] = useState(false);
  const visibleTabs = mobileTabs.filter((tab) => items.some((item) => item.href === tab.href));
  const moreItems = items.filter((item) => !mobileTabs.some((tab) => tab.href === item.href));
  const moreActive = moreItems.some((item) => isNavActive(item.href, pathname));

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#e8e8e8] bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid h-16" style={{ gridTemplateColumns: `repeat(${Math.max(visibleTabs.length + 1, 1)}, minmax(0, 1fr))` }}>
          {visibleTabs.map((item) => {
            const active = isNavActive(item.href, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className="flex min-w-0 flex-col items-center justify-center gap-1 px-1 text-[13px] leading-none"
                style={{ color: active ? "var(--theme)" : "var(--muted-foreground)" }}
              >
                <i className={`tab-icon ${item.icon}`} aria-hidden="true" />
                {navLabel(language, item.href, item.label, strings)}
              </Link>
            );
          })}
          <button
            type="button"
            className="flex flex-col items-center justify-center gap-1 text-[13px] leading-none"
            style={{ color: moreActive ? "var(--theme)" : "var(--muted-foreground)" }}
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(true)}
          >
            <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="6" cy="12" r="1.4" fill="currentColor" />
              <circle cx="12" cy="12" r="1.4" fill="currentColor" />
              <circle cx="18" cy="12" r="1.4" fill="currentColor" />
            </svg>
            {t("more")}
          </button>
        </div>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[78vh] rounded-t-2xl pb-[env(safe-area-inset-bottom)] md:hidden">
          <SheetHeader>
            <SheetTitle>{t("more")}</SheetTitle>
          </SheetHeader>
          <ScrollArea className="max-h-[62vh] px-4 pb-4">
            <div className="space-y-1">
              {moreItems.map((item) => {
                const active = isNavActive(item.href, pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMoreOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-3 text-[13px]"
                    style={{ color: active ? "var(--theme)" : "var(--foreground)" }}
                  >
                    <i className={`submenu-icon ${item.icon}`} aria-hidden="true" />
                    {navLabel(language, item.href, item.label, strings)}
                  </Link>
                );
              })}
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </>
  );
}

function FullscreenButton({ enterLabel, exitLabel }: { enterLabel: string; exitLabel: string }) {
  const [active, setActive] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
    function sync() {
      setActive(Boolean(document.fullscreenElement));
    }
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const label = ready && active ? exitLabel : enterLabel;

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="hidden h-8 w-8 items-center justify-center sm:flex"
      onClick={() => {
        if (!document.fullscreenEnabled) return;
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen();
      }}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      </svg>
    </button>
  );
}

function ThemeMenu() {
  const { colorMode, setColorMode, t } = useAppearance();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const modes = [
    { id: "light" as const, label: t("light") },
    { id: "dark" as const, label: t("dark") },
    { id: "system" as const, label: t("system") },
  ];
  // Keep SSR markup stable until localStorage theme is applied on the client.
  const mode = ready ? colorMode : "system";
  const next = modes[(modes.findIndex((item) => item.id === mode) + 1) % modes.length]!;
  const title = ready ? `${t("theme")}: ${next.label}` : t("theme");
  return (
    <button
      type="button"
      aria-label={t("theme")}
      title={title}
      className="hidden h-8 w-8 items-center justify-center sm:flex"
      onClick={() => setColorMode(next.id)}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
        {mode === "dark" ? (
          <path d="M12 3a8.5 8.5 0 1 0 9 9 7 7 0 0 1-9-9z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
    </button>
  );
}

function LanguageMenu() {
  const { language, setLanguage, t } = useAppearance();
  const [open, setOpen] = useState(false);
  const [locales, setLocales] = useState<string[]>(["en", "am"]);

  useEffect(() => {
    let cancelled = false;
    import("@/lib/i18n-service")
      .then(({ i18nService }) => i18nService.listLocales())
      .then((codes) => {
        if (!cancelled && codes.length) setLocales(codes);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  function choose(next: string) {
    setLanguage(next);
    setOpen(false);
  }

  const labels: Record<string, string> = { en: "English", am: "አማርኛ" };

  return (
    <div className="relative">
      <button type="button" aria-label={t("language")} className="hidden h-8 w-8 items-center justify-center sm:flex" onClick={() => setOpen((value) => !value)}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="12" cy="12" r="8" />
          <path d="M4 12h16M12 4c2.2 2.4 2.2 13.6 0 16M12 4c-2.2 2.4-2.2 13.6 0 16" />
        </svg>
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 max-h-64 w-44 overflow-y-auto rounded-lg border border-[#ececec] bg-white py-1 text-sm text-[#4a4a4a] shadow-lg dark:border-white/10 dark:bg-[#171a22] dark:text-zinc-100">
          {locales.map((code) => (
            <button
              key={code}
              type="button"
              className={`flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-[#f7f7f7] dark:hover:bg-white/5 ${language === code ? "text-[var(--theme)]" : ""}`}
              onClick={() => choose(code)}
            >
              {code === "en" ? <BritishFlag /> : code === "am" ? <EthiopianFlag /> : <span className="w-4 text-[10px] uppercase">{code}</span>}
              {labels[code] ?? code.toUpperCase()}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function BritishFlag() {
  return (
    <svg viewBox="0 0 60 30" className="h-3 w-4 shrink-0" aria-hidden="true">
      <rect width="60" height="30" fill="#012169" />
      <path d="M0 0 L60 30 M60 0 L0 30" stroke="#fff" strokeWidth="8" />
      <path d="M0 0 L60 30 M60 0 L0 30" stroke="#C8102E" strokeWidth="4" />
      <path d="M30 0 V30 M0 15 H60" stroke="#fff" strokeWidth="12" />
      <path d="M30 0 V30 M0 15 H60" stroke="#C8102E" strokeWidth="7" />
    </svg>
  );
}

function EthiopianFlag() {
  return (
    <svg viewBox="0 0 18 12" className="h-3 w-4 shrink-0" aria-hidden="true">
      <rect width="18" height="4" fill="#078930" />
      <rect y="4" width="18" height="4" fill="#FCDD09" />
      <rect y="8" width="18" height="4" fill="#DA121A" />
      <circle cx="9" cy="6" r="2.1" fill="#0F47AF" />
    </svg>
  );
}

export function ProfileMenu() {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const { t } = useAppearance();
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const name = session?.user.name || "Account";
  const email = session?.user.email || "";

  useEffect(() => setReady(true), []);

  async function logout() {
    setOpen(false);
    setPending(true);
    await authClient.signOut();
    router.replace(scopeTelegramHref("/login"));
    router.refresh();
  }

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger
          aria-label={t("profile")}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--theme)_14%,white)] text-xs font-semibold text-[var(--theme)] outline-none"
        >
          {ready ? initials(name) : "ZS"}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
          </DropdownMenuGroup>
          {email ? <p className="truncate px-1.5 pb-1 text-xs text-muted-foreground">{email}</p> : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              setOpen(false);
              setProfile(true);
            }}
          >
            {t("showProfile")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" disabled={pending} onClick={() => void logout()}>
            {t("logout")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {profile ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/30 p-4">
          <section className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-zinc-800">{t("profile")}</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div>
                <dt className="text-zinc-400">{t("name")}</dt>
                <dd>{name}</dd>
              </div>
              <div>
                <dt className="text-zinc-400">{t("email")}</dt>
                <dd>{email}</dd>
              </div>
            </dl>
            <Button type="button" variant="brand" className="mt-5" onClick={() => setProfile(false)}>
              {t("close")}
            </Button>
          </section>
        </div>
      ) : null}
    </>
  );
}

function initials(name: string) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "ZS";
}

const voiceSamples = ["voiceSampleLow", "voiceSampleSold", "voiceSampleWarehouse"] as const;

function AssistantButton() {
  const { t } = useAppearance();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<{ id: string; from: "you" | "assistant"; text: string }[]>([]);
  const listenTimer = useRef<number | null>(null);
  const sampleIndex = useRef(0);

  useEffect(() => {
    setMessages([{ id: "greeting", from: "assistant", text: t("assistantGreeting") }]);
  }, [t]);

  useEffect(
    () => () => {
      if (listenTimer.current) window.clearTimeout(listenTimer.current);
    },
    [],
  );

  function stopListening() {
    if (listenTimer.current) window.clearTimeout(listenTimer.current);
    listenTimer.current = null;
    setListening(false);
  }

  function pushExchange(text: string) {
    const stamp = Date.now();
    setMessages((current) => [
      ...current,
      { id: `${stamp}-you`, from: "you", text },
      { id: `${stamp}-ai`, from: "assistant", text: t("assistantReply") },
    ]);
    setDraft("");
  }

  function send() {
    const text = draft.trim();
    if (!text || listening) return;
    pushExchange(text);
  }

  function speak() {
    if (listening) {
      stopListening();
      return;
    }
    const phrase = t(voiceSamples[sampleIndex.current % voiceSamples.length]);
    sampleIndex.current += 1;
    setListening(true);
    setDraft("");
    listenTimer.current = window.setTimeout(() => {
      setDraft(phrase);
      listenTimer.current = window.setTimeout(() => {
        pushExchange(phrase);
        setListening(false);
        listenTimer.current = null;
      }, 450);
    }, 1100);
  }

  function toggle() {
    stopListening();
    setOpen((value) => !value);
  }

  return (
    <div className="fixed right-4 bottom-24 z-30 flex flex-col items-end md:right-5 md:bottom-5">
      {open ? (
        <section className="mb-3 flex h-[420px] w-[min(360px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_16px_40px_rgba(15,23,42,0.18)]">
          <p className="px-4 pt-3 text-center text-[11px] text-zinc-400">{t("poweredByGemini")}</p>
          <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3 text-sm">
            {messages.map((message) => (
              <p
                key={message.id}
                className={`max-w-[92%] rounded-2xl px-3 py-2 leading-relaxed ${
                  message.from === "you" ? "ml-auto bg-[#e8f0fe] text-[#1a3a6b]" : "bg-[#f1f3f4] text-[#3c4043]"
                }`}
              >
                {message.text}
              </p>
            ))}
          </div>
          {listening ? (
            <p className="px-4 pb-1 text-[11px] font-medium text-[#d93025]" role="status">
              {t("listening")}
            </p>
          ) : null}
          <form
            className="flex items-end gap-2 px-3 pb-3"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <textarea
              value={draft}
              rows={2}
              disabled={listening}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={listening ? t("listening") : t("askAboutStock")}
              className="max-h-24 min-h-10 min-w-0 flex-1 resize-none rounded-xl bg-[#f1f3f4] px-3 py-2 text-sm text-[#3c4043] outline-none placeholder:text-zinc-400 disabled:opacity-70"
            />
            <button
              type="button"
              aria-label={listening ? t("listening") : t("voiceAssist")}
              aria-pressed={listening}
              onClick={speak}
              className={`mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                listening ? "animate-pulse bg-[#d93025] text-white" : "bg-[#e8f0fe] text-[#1a73e8]"
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M6 11a6 6 0 0 0 12 0" strokeLinecap="round" />
                <path d="M12 17v3" strokeLinecap="round" />
                <path d="M9 21h6" strokeLinecap="round" />
              </svg>
            </button>
            <button type="submit" disabled={listening} className="mb-1 shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-[#1a73e8] disabled:opacity-40">
              {t("send")}
            </button>
          </form>
        </section>
      ) : null}
      <button
        type="button"
        aria-label={open ? t("closeAssistant") : t("aiAssistance")}
        onClick={toggle}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1a73e8] text-white shadow-[0_6px_16px_rgba(26,115,232,0.32)]"
      >
        {open ? (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
            <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v8A2.5 2.5 0 0 1 16.5 16H9l-4 3.2V5.5Z" />
          </svg>
        )}
      </button>
    </div>
  );
}

export function NavigationProgress() {
  const pathname = usePathname();
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const timer = useRef<number | null>(null);
  const started = useRef(false);

  function begin() {
    started.current = true;
    setVisible(true);
    setWidth(16);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      setWidth((value) => (value < 88 ? value + 7 : value));
    }, 180);
  }

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("http") || href.startsWith("#") || anchor.getAttribute("target") === "_blank") return;
      if (href === pathname) return;
      begin();
    }
    window.addEventListener("click", onClick);
    window.addEventListener("popstate", begin);
    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("popstate", begin);
    };
  }, [pathname]);

  useEffect(() => {
    if (!started.current) return;
    if (timer.current) window.clearInterval(timer.current);
    setWidth(100);
    const hide = window.setTimeout(() => {
      started.current = false;
      setVisible(false);
      setWidth(0);
    }, 280);
    return () => window.clearTimeout(hide);
  }, [pathname]);

  if (!visible) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[80] h-[3px] bg-[color-mix(in_srgb,var(--theme)_14%,white)]">
      <div className="h-full bg-[var(--theme)] transition-[width] duration-200 ease-out" style={{ width: `${width}%` }} />
    </div>
  );
}

function HeaderGlyph({ children, label }: { children: ReactNode; label: string }) {
  return (
    <span className="hidden h-8 w-8 items-center justify-center sm:flex" title={label}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
        {children}
      </svg>
    </span>
  );
}
