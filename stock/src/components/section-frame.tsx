"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { SectionTree } from "@/components/section-tree";
import type { SectionLink } from "@/lib/section-nav";
import { isTelegramPath } from "@/lib/telegram";

export function SectionFrame({ nodes, children }: { nodes: SectionLink[]; children: React.ReactNode }) {
  const telegram = isTelegramPath(usePathname());
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <nav className={telegram ? "-mx-3 overflow-x-auto px-3" : "-mx-4 overflow-x-auto px-4 md:hidden"}>
        <Suspense fallback={null}>
          <SectionTree nodes={nodes} variant="chips" />
        </Suspense>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
