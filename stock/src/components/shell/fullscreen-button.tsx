"use client";

import { memo, useSyncExternalStore } from "react";
import { HeaderButton } from "@/components/shell/header-button";
import { useT } from "@/lib/appearance";

function subscribe(changed: () => void) {
  document.addEventListener("fullscreenchange", changed);
  return () => document.removeEventListener("fullscreenchange", changed);
}

function toggle() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

export const FullscreenButton = memo(function FullscreenButton() {
  const t = useT();
  const active = useSyncExternalStore(subscribe, () => Boolean(document.fullscreenElement), () => false);
  const label = active ? t("exitFullscreen") : t("fullscreen");
  return (
    <HeaderButton label={label} title={label} onClick={toggle} className="hidden sm:flex">
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    </HeaderButton>
  );
});
