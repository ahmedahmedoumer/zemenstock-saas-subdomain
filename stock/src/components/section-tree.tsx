"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppearance } from "@/lib/appearance";
import { SectionLink, linkActive, sectionIcon, sectionLabel } from "@/lib/section-nav";

function flattenLinks(nodes: SectionLink[]): SectionLink[] {
  const links: SectionLink[] = [];
  for (const node of nodes) {
    if (node.href) links.push(node);
    if (node.children?.length) links.push(...flattenLinks(node.children));
  }
  return links;
}

export function SectionTree({
  nodes,
  onNavigate,
  variant = "panel",
}: {
  nodes: SectionLink[];
  language?: string;
  onNavigate?: () => void;
  variant?: "panel" | "menu" | "chips";
}) {
  const { t } = useAppearance();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  if (variant === "chips") {
    return (
      <ul className="flex w-max gap-2">
        {flattenLinks(nodes).map((node) => {
          const active = node.href ? linkActive(node.href, pathname, search) : false;
          return (
            <li key={`${node.key}-${node.href}`}>
              <Link
                href={node.href ?? "#"}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] whitespace-nowrap ${
                  active
                    ? "bg-[var(--theme)] font-medium text-white"
                    : "border border-[#ececec] bg-white text-[#4a4a4a] dark:border-white/10 dark:bg-[#171a22] dark:text-zinc-100"
                }`}
              >
                <i className={`submenu-icon ${sectionIcon(node)}`} aria-hidden="true" />
                {sectionLabel(node.key, t)}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ul className={variant === "panel" ? "py-1" : "py-1"}>
      {nodes.map((node) => {
        const active = node.href ? linkActive(node.href, pathname, search) : false;
        const label = sectionLabel(node.key, t);
        return (
          <li key={`${node.key}-${node.href ?? "group"}`}>
            {node.href ? (
              <Link
                href={node.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={
                  variant === "panel"
                    ? `flex items-center gap-2 border-l-4 px-4 py-2.5 text-[13px] ${
                        active
                          ? "border-l-[var(--theme)] bg-[color-mix(in_srgb,var(--theme)_16%,transparent)] font-medium text-[var(--theme)]"
                          : "border-l-transparent text-[#4a4a4a] hover:bg-[#fafafa] dark:text-zinc-200 dark:hover:bg-white/10"
                      }`
                    : `flex items-center gap-2 px-5 py-3 text-[13px] ${
                        active
                          ? "bg-[color-mix(in_srgb,var(--theme)_16%,transparent)] font-medium text-[var(--theme)]"
                          : "text-[#4a4a4a] hover:bg-[#f4f4f5] hover:text-[var(--theme)] dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-[var(--theme)]"
                      }`
                }
              >
                <i className={`submenu-icon ${sectionIcon(node)}`} aria-hidden="true" />
                {label}
              </Link>
            ) : (
              <p
                className={
                  variant === "panel"
                    ? "px-4 pt-2 text-xs font-semibold uppercase tracking-wide text-zinc-400"
                    : "px-5 pt-3 text-[13px] font-semibold text-[#332e38] dark:text-zinc-100"
                }
              >
                {label}
              </p>
            )}
            {node.children?.length ? (
              <div className={variant === "panel" ? "ml-3 border-l border-[#f0f0f0] dark:border-white/10" : "ml-3 border-l border-[#eee] dark:border-white/10"}>
                <SectionTree nodes={node.children} onNavigate={onNavigate} variant={variant} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
