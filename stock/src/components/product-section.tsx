"use client";

import { SectionFrame } from "@/components/section-frame";
import { productSections } from "@/lib/section-nav";

export function ProductSection({ children }: { children: React.ReactNode }) {
  return <SectionFrame nodes={productSections}>{children}</SectionFrame>;
}
