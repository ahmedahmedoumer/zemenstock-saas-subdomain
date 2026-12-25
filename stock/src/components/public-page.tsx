"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { LanguageToggle } from "@/components/language-toggle";

/** A page of the main site that anyone can read, such as the privacy policy. */
export function PublicPage({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <main className="landing h-dvh overflow-y-auto bg-background text-foreground">
      <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:py-14">
        <div className="mb-8 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 font-bold">
            <BrandMark /> Zemen Stock
          </Link>
          <LanguageToggle />
        </div>
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {note ? <p className="mt-2 text-sm text-muted-foreground">{note}</p> : null}
        <div className="mt-8 space-y-8 leading-relaxed">{children}</div>
      </div>
    </main>
  );
}
