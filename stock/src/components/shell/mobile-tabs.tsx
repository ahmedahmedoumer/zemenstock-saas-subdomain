"use client";

import Link from "next/link";
import { memo } from "react";
import { LanguageToggle } from "@/components/language-toggle";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAppearance } from "@/lib/appearance";
import { navLabel } from "@/lib/i18n";
import { isNavActive, mobileTabs, type NavItem } from "@/lib/navigation";
import { useShell } from "@/stores/shell";

export const MobileTabs = memo(function MobileTabs({ pathname, items }: { pathname: string; items: NavItem[] }) {
  const { language, strings, t } = useAppearance();
  const moreOpen = useShell((state) => state.popover === "more");
  const setPopover = useShell((state) => state.setPopover);
  const visibleTabs = mobileTabs.filter((tab) => items.some((item) => item.href === tab.href));
  const moreItems = items.filter((item) => !mobileTabs.some((tab) => tab.href === item.href));
  const moreActive = moreItems.some((item) => isNavActive(item.href, pathname));

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="grid h-16" style={{ gridTemplateColumns: `repeat(${Math.max(visibleTabs.length + 1, 1)}, minmax(0, 1fr))` }}>
          {visibleTabs.map((item) => {
            const active = isNavActive(item.href, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className="flex min-w-0 flex-col items-center justify-center gap-1 px-1 text-[12px] leading-none transition-colors"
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
            onClick={() => setPopover("more")}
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
      <Sheet open={moreOpen} onOpenChange={(next) => setPopover(next ? "more" : null)}>
        <SheetContent side="bottom" className="max-h-[78vh] rounded-t-2xl pb-[env(safe-area-inset-bottom)] md:hidden">
          <SheetHeader>
            <SheetTitle>{t("more")}</SheetTitle>
          </SheetHeader>
          <ScrollArea className="max-h-[62vh] px-4 pb-4">
            <div className="space-y-1">
              <div className="mb-2 flex items-center justify-between rounded-lg bg-muted px-3 py-2.5 text-[13px]">
                {t("language")} <LanguageToggle />
              </div>
              {moreItems.map((item) => {
                const active = isNavActive(item.href, pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setPopover(null)}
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
});
