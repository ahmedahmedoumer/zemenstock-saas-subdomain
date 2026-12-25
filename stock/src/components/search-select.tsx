"use client";

import { useEffect, useMemo, useRef } from "react";
import { drawerFieldClass } from "@/components/filter-drawer";
import { usePageStore } from "@/lib/use-page-store";

export function SearchSelect({
  label,
  value,
  onChange,
  options,
  placeholder,
  emptyLabel,
  searchLabel,
  noMatchLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder: string;
  emptyLabel: string;
  searchLabel: string;
  noMatchLabel: string;
}) {
  const [{ open, query }, set] = usePageStore(() => ({
    open: false,
    query: "",
  }));
  const root = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) => option.label.toLowerCase().includes(needle));
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) set({ open: false });
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open, set]);

  return (
    <div ref={root} className="relative block text-sm text-zinc-500">
      <span>{label}</span>
      <button
        type="button"
        className={`${drawerFieldClass} flex items-center justify-between text-left`}
        onClick={() => {
          set(({ open: current }) => ({ open: !current }));
          set({ query: "" });
        }}
      >
        <span className={selected ? "text-[#222]" : "text-zinc-400"}>{selected?.label ?? placeholder}</span>
        <span aria-hidden>▾</span>
      </button>
      {open ? (
        <div className="absolute z-20 mt-1 w-full rounded-md border border-[#e6e6e6] bg-white p-2 shadow-lg">
          <input
            value={query}
            onChange={(event) => set({ query: event.target.value })}
            placeholder={searchLabel}
            className={drawerFieldClass}
            autoFocus
          />
          <div className="mt-2 max-h-48 overflow-y-auto">
            <button
              type="button"
              className="block w-full rounded px-2 py-1.5 text-left text-sm text-[#222] hover:bg-[#f4f6fb]"
              onClick={() => {
                onChange("");
                set({ open: false });
              }}
            >
              {emptyLabel}
            </button>
            {visible.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-[#f4f6fb] ${
                  option.value === value ? "font-medium text-[var(--theme)]" : "text-[#222]"
                }`}
                onClick={() => {
                  onChange(option.value);
                  set({ open: false });
                }}
              >
                {option.label}
              </button>
            ))}
            {visible.length === 0 ? <p className="px-2 py-1.5 text-sm text-zinc-400">{noMatchLabel}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
