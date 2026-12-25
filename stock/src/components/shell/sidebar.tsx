"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { memo, Suspense, useCallback, useEffect, useMemo, useRef, type PointerEvent } from "react";
import { SectionTree } from "@/components/section-tree";
import { useAppearance } from "@/lib/appearance";
import { navLabel } from "@/lib/i18n";
import { isNavActive, type NavItem } from "@/lib/navigation";
import { childNav } from "@/lib/section-nav";
import { useShell } from "@/stores/shell";

/** How long the pointer may be outside before hovered child tabs close. */
const LEAVE_DELAY = 180;

/** The column of large tabs on computers. Eight fill the height under the header, and the rest scroll. */
export const Sidebar = memo(function Sidebar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const open = useShell((state) => state.sidebarOpen);
  const closeSection = useShell((state) => state.closeSection);
  const root = useRef<HTMLDivElement>(null);
  const leaving = useRef<number | undefined>(undefined);
  const activeHref = useMemo(() => items.find((item) => isNavActive(item.href, pathname))?.href, [items, pathname]);

  const stay = useCallback(() => window.clearTimeout(leaving.current), []);
  const leave = useCallback(() => {
    window.clearTimeout(leaving.current);
    leaving.current = window.setTimeout(() => {
      if (!useShell.getState().pinned) closeSection();
    }, LEAVE_DELAY);
  }, [closeSection]);

  useEffect(() => {
    function outside(event: globalThis.PointerEvent) {
      if (!root.current?.contains(event.target as Node)) closeSection();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") closeSection();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.clearTimeout(leaving.current);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      closeSection();
    };
  }, [closeSection]);

  return (
    <div ref={root} onPointerEnter={stay} onPointerLeave={leave} className="relative z-30 hidden h-full shrink-0 md:block">
      <aside
        className={`side-tabs h-full overflow-x-hidden overflow-y-auto overscroll-contain transition-[width] duration-300 ease-out ${open ? "w-[var(--side-width)]" : "w-0"}`}
        inert={!open}
      >
        <nav>
          <ul className="w-[var(--side-width)]">
            {items.map((item) => (
              <SidebarTab key={item.href} item={item} active={item.href === activeHref} />
            ))}
          </ul>
        </nav>
      </aside>
      <ChildTabs items={items} />
    </div>
  );
});

const SidebarTab = memo(function SidebarTab({ item, active }: { item: NavItem; active: boolean }) {
  const label = useNavLabel(item);
  const hasChildren = Boolean(childNav(item.href));
  const open = useShell((state) => state.section === item.href);
  const hoverSection = useShell((state) => state.hoverSection);
  const clickSection = useShell((state) => state.clickSection);
  const closeSection = useShell((state) => state.closeSection);
  const row = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (active) row.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onPointerEnter = useCallback(
    // A finger also "enters" just before its click, which would then close the tabs again.
    (event: PointerEvent) => {
      if (event.pointerType === "mouse") hoverSection(hasChildren ? item.href : null);
    },
    [hasChildren, hoverSection, item.href],
  );
  const onClick = useCallback(() => clickSection(item.href), [clickSection, item.href]);

  const look = active ? "is-active" : open ? "is-open" : "";
  const inside = (
    <>
      <i className={`side-icon ${item.icon}`} aria-hidden="true" />
      <span className="line-clamp-2 leading-tight">{label}</span>
    </>
  );

  return (
    <li ref={row} onPointerEnter={onPointerEnter} className="snap-start">
      {hasChildren ? (
        <button type="button" onClick={onClick} aria-expanded={open} aria-controls="child-tabs" aria-current={active ? "true" : undefined} className={`side-tab ${look}`}>
          {inside}
        </button>
      ) : (
        <Link href={item.href} onClick={closeSection} aria-current={active ? "page" : undefined} className={`side-tab ${look}`}>
          {inside}
        </Link>
      )}
    </li>
  );
});

/** The child tabs of the hovered or clicked tab, over the left edge of the page. */
function ChildTabs({ items }: { items: NavItem[] }) {
  const section = useShell((state) => state.section);
  const item = section ? items.find((entry) => entry.href === section) : undefined;
  const nodes = item ? childNav(item.href) : undefined;
  if (!item || !nodes) return null;
  return (
    <ChildPanel key={item.href} item={item}>
      <Suspense fallback={null}>
        <CloseOnNavigation />
        <SectionTree nodes={nodes} variant="menu" onNavigate={useShell.getState().closeSection} />
      </Suspense>
    </ChildPanel>
  );
}

function ChildPanel({ item, children }: { item: NavItem; children: React.ReactNode }) {
  const label = useNavLabel(item);
  return (
    <nav
      id="child-tabs"
      aria-label={label}
      className="unfold absolute inset-y-0 left-full w-56 overflow-y-auto overscroll-contain border-l border-[var(--side-line)] bg-[var(--sidebar-bg)] py-3 text-[var(--sidebar-text)] shadow-[8px_0_24px_-12px_rgba(15,23,42,0.18)]"
    >
      {children}
    </nav>
  );
}

/** Closes the tabs when the page changes in another way, such as the back button. */
function CloseOnNavigation() {
  const place = `${usePathname()}?${useSearchParams()}`;
  const opened = useRef(place);
  useEffect(() => {
    if (opened.current !== place) useShell.getState().closeSection();
  }, [place]);
  return null;
}

function useNavLabel(item: NavItem) {
  return useAppearance((state) => navLabel(state.language, item.href, item.label, state.strings));
}
