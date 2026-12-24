"use client";

import { SectionFrame } from "@/components/section-frame";
import { storeSections } from "@/lib/section-nav";

export function StoreSection({ children }: { children: React.ReactNode }) {
  return <SectionFrame nodes={storeSections}>{children}</SectionFrame>;
}
