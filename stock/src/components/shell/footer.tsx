"use client";

import { memo } from "react";
import { useAppearance, useT } from "@/lib/appearance";
import { useCompanySettings } from "@/lib/queries";

/** The line under every page. It stays in view while the page scrolls. */
export const Footer = memo(function Footer({ className = "" }: { className?: string }) {
  const t = useT();
  const text = useAppearance((state) => state.settings.footer);
  const localName = useAppearance((state) => state.settings.company);
  const company = useCompanySettings().data?.company || localName;
  return (
    <footer className={`shrink-0 items-center justify-between gap-4 text-xs text-muted-foreground ${className}`}>
      <p className="truncate font-semibold text-foreground">{text || t("footerTitle")}</p>
      <p className="truncate">
        © {new Date().getFullYear()} {company} · {t("footerMadeBy")}
      </p>
    </footer>
  );
});
