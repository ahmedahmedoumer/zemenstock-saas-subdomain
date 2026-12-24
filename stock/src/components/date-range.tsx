"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { useAppearance } from "@/lib/appearance";

const dateClass = "mt-1 h-10 w-full min-w-0 text-sm";

export function DateField({
  label,
  className = "",
  ...props
}: ComponentProps<"input"> & { label?: string }) {
  return (
    <label className={`block min-w-0 text-xs text-zinc-500 sm:text-sm ${className}`}>
      {label}
      <Input type="date" className={dateClass} {...props} />
    </label>
  );
}

export function DateRange({
  from,
  to,
  onFrom,
  onTo,
  fromLabel,
  toLabel,
}: {
  from: string;
  to: string;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
  fromLabel?: string;
  toLabel?: string;
}) {
  const { t } = useAppearance();
  return (
    <div className="grid w-full min-w-0 grid-cols-1 gap-2 min-[380px]:grid-cols-2">
      <DateField label={fromLabel ?? t("fromDate")} value={from} max={to} onChange={(event) => onFrom(event.target.value)} />
      <DateField label={toLabel ?? t("toDate")} value={to} min={from} onChange={(event) => onTo(event.target.value)} />
    </div>
  );
}
