"use client";

import Link from "next/link";
import { memo } from "react";
import { BrandMark } from "@/components/brand-mark";
import { useAppearance, useT } from "@/lib/appearance";

export const BrandLogo = memo(function BrandLogo({ className = "" }: { className?: string }) {
  const t = useT();
  const logo = useAppearance((state) => state.settings.logo);
  const company = useAppearance((state) => state.settings.company);
  return (
    <Link href="/" className={`flex items-center justify-center ${className}`} aria-label={t("home")}>
      {/* The logo is a small data address from this browser, so there is nothing for next/image to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {logo ? <img src={logo} alt={company || t("home")} className="max-h-full max-w-full object-contain" /> : <BrandMark className="size-11" />}
    </Link>
  );
});
