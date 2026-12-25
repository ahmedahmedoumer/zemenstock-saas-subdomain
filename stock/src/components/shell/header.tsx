"use client";

import { ScanLine } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { BrandLogo } from "@/components/shell/brand-logo";
import { FullscreenButton } from "@/components/shell/fullscreen-button";
import { LanguageMenu } from "@/components/shell/language-menu";
import { NotificationsMenu } from "@/components/shell/notifications-menu";
import { ProfileMenu } from "@/components/shell/profile-menu";
import { ThemeMenu } from "@/components/shell/theme-menu";
import { useT } from "@/lib/appearance";
import { useShell } from "@/stores/shell";

export const Header = memo(function Header({ showPos }: { showPos: boolean }) {
  const t = useT();
  const sidebarOpen = useShell((state) => state.sidebarOpen);
  const toggleSidebar = useShell((state) => state.toggleSidebar);
  return (
    <header className="z-40 flex h-16 shrink-0 items-center justify-between gap-3 bg-card shadow-[0_1px_12px_rgb(15_23_42/0.08)] pr-4 md:h-20 md:pr-6">
      <div className="flex min-w-0 items-center">
        <BrandLogo className="h-12 w-20 px-2 md:h-[3.75rem] md:w-[var(--side-width)] md:px-3" />
        <button
          type="button"
          aria-label={sidebarOpen ? t("hideSidebar") : t("showSidebar")}
          aria-expanded={sidebarOpen}
          onClick={toggleSidebar}
          className="ml-5 hidden size-11 items-center justify-center rounded-xl transition-colors hover:bg-muted hover:text-[var(--theme)] md:flex"
        >
          <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
            <path d="M2 6h20M2 12h20M2 18h20" />
          </svg>
        </button>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 text-muted-foreground sm:gap-2">
        {showPos ? (
          <Link
            href="/pos"
            className="mr-1 inline-flex h-9 items-center gap-2 rounded-xl bg-[var(--theme)] px-3.5 text-sm font-semibold text-white transition hover:bg-[color-mix(in_srgb,var(--theme)_86%,black)]"
          >
            <ScanLine className="size-4" aria-hidden="true" /> {t("pos")}
          </Link>
        ) : null}
        <NotificationsMenu />
        <FullscreenButton />
        <ThemeMenu />
        <LanguageMenu />
        <ProfileMenu />
      </div>
    </header>
  );
});
