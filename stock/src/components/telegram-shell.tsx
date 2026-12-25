"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";
import { AppAlerts } from "@/components/app-alerts";
import { NavigationProgress } from "@/components/shell/navigation-progress";
import { NotificationsMenu } from "@/components/shell/notifications-menu";
import { PageBoundary } from "@/components/shell/page-boundary";
import { ProfileMenu } from "@/components/shell/profile-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PageGuard, useAccess } from "@/lib/access";
import { ResponsiveTables } from "@/components/responsive-tables";
import { StockTexts, useAppearance } from "@/lib/appearance";
import { navLabel } from "@/lib/i18n";
import { isNavActive, mobileTabs, primaryNav, visiblePrimaryNav, type NavItem } from "@/lib/navigation";
import { isTelegramTabRoot, telegramHref, toAppPath } from "@/lib/telegram";
import { useTelegramWebApp } from "@/lib/telegram-router";
import { useShell } from "@/stores/shell";

export function TelegramRuntime() {
  useTelegramWebApp(usePathname());
  return null;
}

export function TelegramFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh justify-center bg-[#d9dee8]">
      <div className="tg-app relative flex h-dvh w-full max-w-[480px] transform-gpu flex-col overflow-hidden bg-background text-foreground shadow-[0_0_40px_rgba(15,23,42,0.12)]">
        {children}
      </div>
    </div>
  );
}

export function TelegramShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { language, setLanguage, strings, t } = useAppearance();
  const access = useAccess();
  const appPath = toAppPath(pathname);
  const current = primaryNav.find((item) => isNavActive(item.href, appPath));
  const title = current ? navLabel(language, current.href, current.label, strings) : "Zemen Stock";
  const showBack = !isTelegramTabRoot(pathname);

  return (
    <TelegramFrame>
      <StockTexts />
      <NavigationProgress />
      <AppAlerts />
      <header className="z-40 flex h-14 shrink-0 items-center gap-1 border-b border-[#eef0f6] bg-white px-2">
        {showBack ? (
          <Link
            href={telegramHref(parentPath(appPath))}
            aria-label="Back"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-600"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M15 6 9 12l6 6" />
            </svg>
          </Link>
        ) : (
          <span className="w-2 shrink-0" />
        )}
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-zinc-800">{title}</h1>
        {access.canOpen("sales") ? (
          <Link
            href={telegramHref("/pos")}
            className="shrink-0 rounded-full border border-[var(--theme)] px-3 py-1.5 text-xs font-semibold text-[var(--theme)]"
          >
            {t("pos")}
          </Link>
        ) : null}
        <NotificationsMenu />
        <button
          type="button"
          aria-label={t("language")}
          className="flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-xs font-semibold text-zinc-600"
          onClick={() => setLanguage(language === "en" ? "am" : "en")}
        >
          {language === "en" ? "አማ" : "EN"}
        </button>
        <ProfileMenu />
      </header>
      <main className="page-frame min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
        <PageGuard>
          <ResponsiveTables>
            <PageBoundary key={pathname}>{children}</PageBoundary>
          </ResponsiveTables>
        </PageGuard>
      </main>
      <TelegramTabs pathname={pathname} />
    </TelegramFrame>
  );
}

function parentPath(appPath: string) {
  if (appPath === "/") return "/";
  const parts = appPath.split("/").filter(Boolean);
  parts.pop();
  return parts.length ? `/${parts.join("/")}` : "/";
}

function TelegramTabs({ pathname }: { pathname: string }) {
  const access = useAccess();
  const { language, strings, t } = useAppearance();
  const moreOpen = useShell((state) => state.popover === "more");
  const setPopover = useShell((state) => state.setPopover);
  const visibleNav = visiblePrimaryNav().filter((item) => access.canOpenAny(item.modules));
  const visibleTabs = mobileTabs.filter((tab) => visibleNav.some((item) => item.href === tab.href));
  const moreItems = visibleNav.filter((item) => !mobileTabs.some((tab) => tab.href === item.href));
  const moreActive = moreItems.some((item) => isNavActive(item.href, pathname));
  const columns = Math.max(visibleTabs.length + (moreItems.length ? 1 : 0), 1);

  return (
    <>
      <nav aria-label="Primary" className="shrink-0 border-t border-[#e8e8e8] bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="grid h-16" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {visibleTabs.map((item) => (
            <TabLink key={item.href} item={item} pathname={pathname} language={language} strings={strings} onNavigate={() => setPopover(null)} />
          ))}
          {moreItems.length ? (
            <button
              type="button"
              className="flex min-w-0 flex-col items-center justify-center gap-1 px-1 text-[13px] leading-none"
              style={{ color: moreActive ? "var(--theme)" : "var(--muted-foreground)" }}
              aria-expanded={moreOpen}
              onClick={() => setPopover("more")}
            >
              <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <circle cx="6" cy="12" r="1.4" fill="currentColor" />
                <circle cx="12" cy="12" r="1.4" fill="currentColor" />
                <circle cx="18" cy="12" r="1.4" fill="currentColor" />
              </svg>
              {t("more")}
            </button>
          ) : null}
        </div>
      </nav>
      <Sheet open={moreOpen} onOpenChange={(next) => setPopover(next ? "more" : null)}>
        <SheetContent side="bottom" className="max-h-[78vh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader>
            <SheetTitle>{t("more")}</SheetTitle>
          </SheetHeader>
          <ScrollArea className="max-h-[62vh] px-2 pb-4">
            <div className="space-y-1">
              {moreItems.map((item) => {
                const active = isNavActive(item.href, pathname);
                return (
                  <Link
                    key={item.href}
                    href={telegramHref(item.href)}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setPopover(null)}
                    className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-3 text-[13px]"
                    style={{ color: active ? "var(--theme)" : "var(--foreground)", background: active ? "color-mix(in srgb, var(--theme) 16%, transparent)" : undefined }}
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

function TabLink({
  item,
  pathname,
  language,
  strings,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  language: string;
  strings: Record<string, string>;
  onNavigate: () => void;
}) {
  const active = isNavActive(item.href, pathname);
  return (
    <Link
      href={telegramHref(item.href)}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className="flex min-w-0 flex-col items-center justify-center gap-1 px-1 text-[13px] leading-none"
      style={{ color: active ? "var(--theme)" : "var(--muted-foreground)" }}
    >
      <i className={`tab-icon ${item.icon}`} aria-hidden="true" />
      {navLabel(language, item.href, item.label, strings)}
    </Link>
  );
}
