"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function FilterSelect({
  label,
  value,
  onValueChange,
  options,
  placeholder = "Choose",
  emptyLabel,
  className = "",
}: {
  label?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  emptyLabel?: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      {label ? <p className="mb-1 text-xs text-zinc-400 sm:text-sm">{label}</p> : null}
      <Select
        value={value || (emptyLabel ? "all" : undefined)}
        onValueChange={(next) => onValueChange(!next || next === "all" ? "" : next)}
      >
        <SelectTrigger className="h-10 w-full max-w-full min-w-0" aria-label={label ?? placeholder}>
          <SelectValue placeholder={placeholder}>
            {(chosen: string) => (chosen === "all" && emptyLabel ? emptyLabel : (options.find((option) => option.value === chosen)?.label ?? placeholder))}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {emptyLabel ? <SelectItem value="all">{emptyLabel}</SelectItem> : null}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
