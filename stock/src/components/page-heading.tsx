"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { memo } from "react";
import { useAppearance, useT } from "@/lib/appearance";
import { navLabel } from "@/lib/i18n";
import { isNavActive, primaryNav } from "@/lib/navigation";
import { childNav, currentLink } from "@/lib/section-nav";
import { toAppPath } from "@/lib/telegram";

/** The title of a page, the way back beside it, and a line under both. */
export function PageHeading({ title, crumb, crumbHref, note }: { title: string; crumb?: string; crumbHref?: string; note?: string }) {
  return (
    <div className="page-heading">
      <h1>{title}</h1>
      {crumb && crumbHref ? (
        <p className="flex items-center gap-2.5 text-sm">
          <Link href={crumbHref} className="transition-colors hover:text-[var(--theme)]">
            {crumb}
          </Link>
          <span className="h-4 w-0.5 bg-foreground/80" aria-hidden="true" />
          <span className="text-muted-foreground">{title}</span>
        </p>
      ) : null}
      {note ? <p className="w-full text-sm text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/** The counter needs the whole height, and the customer screen has its own title. */
const untitled = ["/pos", "/pos/customer"];

/**
 * The heading of any page that does not bring its own, named after the tab that opened it.
 * A page with its own `h1` hides this one, which the styles decide so that nothing flickers.
 */
export const AutoHeading = memo(function AutoHeading() {
  const t = useT();
  const path = toAppPath(usePathname());
  const search = useSearchParams().toString();
  const section = primaryNav.find((item) => isNavActive(item.href, path));
  const parent = useAppearance((state) => (section ? navLabel(state.language, section.href, section.label, state.strings) : ""));
  if (!section || untitled.includes(path)) return null;

  const link = currentLink(childNav(section.href) ?? [], path, search);
  // "List all products" is what the tab does. The page it opens is "All products".
  const all = link?.key.replace(/^list/, "all") ?? "";
  const title = link ? (t(all) === all ? t(link.key) : t(all)) : parent;
  return (
    <div className="auto-heading">
      <PageHeading title={title} crumb={link ? parent : undefined} crumbHref={section.href} />
    </div>
  );
});
