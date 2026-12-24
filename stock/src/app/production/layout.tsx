"use client";

import { SectionFrame } from "@/components/section-frame";
import { productionSections } from "@/lib/section-nav";

export default function ProductionLayout({ children }: { children: React.ReactNode }) {
  return <SectionFrame nodes={productionSections}>{children}</SectionFrame>;
}
