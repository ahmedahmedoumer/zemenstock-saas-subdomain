"use client";

import { memo, useCallback } from "react";
import { HeaderButton } from "@/components/shell/header-button";
import { useAppearance, useT, type ColorMode } from "@/lib/appearance";

const modes: ColorMode[] = ["light", "dark", "system"];

export const ThemeMenu = memo(function ThemeMenu() {
  const t = useT();
  const mode = useAppearance((state) => state.colorMode);
  const setColorMode = useAppearance((state) => state.setColorMode);
  const next = modes[(modes.indexOf(mode) + 1) % modes.length];
  const change = useCallback(() => setColorMode(next), [next, setColorMode]);
  return (
    <HeaderButton label={t("theme")} title={`${t("theme")}: ${t(next)}`} onClick={change} className="hidden sm:flex">
      {mode === "dark" ? (
        <path d="M12 3a8.5 8.5 0 1 0 9 9 7 7 0 0 1-9-9z" />
      ) : (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </>
      )}
    </HeaderButton>
  );
});
