"use client";

import { useQuery } from "@tanstack/react-query";
import { memo, useCallback } from "react";
import { HeaderButton } from "@/components/shell/header-button";
import { listLocales } from "@/lib/api";
import { useAppearance, useT } from "@/lib/appearance";
import { queryKeys } from "@/lib/queries";
import { useShell } from "@/stores/shell";

const labels: Record<string, string> = { en: "English", am: "አማርኛ" };
const builtIn = ["en", "am"];

export const LanguageMenu = memo(function LanguageMenu() {
  const t = useT();
  const language = useAppearance((state) => state.language);
  const setLanguage = useAppearance((state) => state.setLanguage);
  const open = useShell((state) => state.popover === "language");
  const togglePopover = useShell((state) => state.togglePopover);
  const setPopover = useShell((state) => state.setPopover);
  // The stock's own languages are only needed once the menu opens.
  const { data } = useQuery({ queryKey: queryKeys.locales, queryFn: listLocales, enabled: open, staleTime: 5 * 60_000 });
  const locales = data?.length ? data : builtIn;

  const toggle = useCallback(() => togglePopover("language"), [togglePopover]);

  return (
    <div className="relative">
      <HeaderButton label={t("language")} expanded={open} onClick={toggle} className="hidden sm:flex">
        <circle cx="12" cy="12" r="8" />
        <path d="M4 12h16M12 4c2.2 2.4 2.2 13.6 0 16M12 4c-2.2 2.4-2.2 13.6 0 16" />
      </HeaderButton>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 max-h-64 w-44 overflow-y-auto rounded-lg border border-border bg-popover py-1 text-sm text-popover-foreground shadow-lg">
          {locales.map((code) => (
            <button
              key={code}
              type="button"
              className={`flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted ${language === code ? "text-[var(--theme)]" : ""}`}
              onClick={() => {
                setLanguage(code);
                setPopover(null);
              }}
            >
              {code === "en" ? <BritishFlag /> : code === "am" ? <EthiopianFlag /> : <span className="w-4 text-[10px] uppercase">{code}</span>}
              {labels[code] ?? code.toUpperCase()}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
});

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
