"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { create } from "zustand";

/** How far the line at the top is, in percent. Null hides it. */
const useProgress = create<{ width: number | null }>()(() => ({ width: null }));
let timer: number | undefined;

function begin() {
  window.clearInterval(timer);
  useProgress.setState({ width: 16 });
  timer = window.setInterval(() => {
    useProgress.setState(({ width }) => (width !== null && width < 88 ? { width: width + 7 } : { width }));
  }, 180);
}

export function NavigationProgress() {
  const pathname = usePathname();
  const width = useProgress((state) => state.width);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("http") || href.startsWith("#") || anchor.getAttribute("target") === "_blank") return;
      // Only a new path ends the line, so a change of tab on the same page must not start it.
      if (href.split(/[?#]/)[0] === pathname) return;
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
    window.clearInterval(timer);
    if (useProgress.getState().width === null) return;
    useProgress.setState({ width: 100 });
    const hide = window.setTimeout(() => useProgress.setState({ width: null }), 280);
    return () => window.clearTimeout(hide);
  }, [pathname]);

  if (width === null) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[80] h-[3px] bg-[color-mix(in_srgb,var(--theme)_14%,white)]">
      <div className="h-full bg-[var(--theme)] transition-[width] duration-200 ease-out" style={{ width: `${width}%` }} />
    </div>
  );
}
