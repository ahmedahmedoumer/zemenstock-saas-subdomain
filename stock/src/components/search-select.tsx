"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { drawerFieldClass } from "@/components/filter-drawer";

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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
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
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  return (
    <div ref={root} className="relative block text-sm text-zinc-500">
      <span>{label}</span>
      <button
        type="button"
        className={`${drawerFieldClass} flex items-center justify-between text-left`}
        onClick={() => {
          setOpen((current) => !current);
          setQuery("");
        }}
      >
        <span className={selected ? "text-[#222]" : "text-zinc-400"}>{selected?.label ?? placeholder}</span>
        <span aria-hidden>▾</span>
      </button>
      {open ? (
        <div className="absolute z-20 mt-1 w-full rounded-md border border-[#e6e6e6] bg-white p-2 shadow-lg">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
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
                setOpen(false);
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
                  setOpen(false);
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
