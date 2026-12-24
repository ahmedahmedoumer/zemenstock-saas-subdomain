"use client";

import { SectionFrame } from "@/components/section-frame";
import { hrmSections } from "@/lib/section-nav";

export function HrmSection({ children }: { children: React.ReactNode }) {
  return <SectionFrame nodes={hrmSections}>{children}</SectionFrame>;
}
