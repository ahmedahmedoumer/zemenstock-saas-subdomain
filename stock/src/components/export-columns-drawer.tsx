"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAppearance } from "@/lib/appearance";

export type ExportColumn = { id: string; label: string };

export function ExportColumnsDrawer({
  open,
  title,
  columns,
  selected,
  error,
  onClose,
  onToggle,
  onSelectAll,
  onPdf,
  onExcel,
  children,
}: {
  open: boolean;
  title: string;
  columns: ExportColumn[];
  selected: string[];
  error?: string | null;
  onClose: () => void;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onPdf: () => void;
  onExcel: () => void;
  children?: ReactNode;
}) {
  const { t } = useAppearance();
  const allSelected = columns.length > 0 && columns.every((column) => selected.includes(column.id));
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="right" className="flex h-full w-full max-w-sm flex-col gap-0 p-0">
        <SheetHeader className="border-b border-[#eee]">
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {children}
          <div className="flex items-center justify-between">
            <p className="text-sm text-zinc-500">{t("chooseColumns")}</p>
            <button type="button" className="text-sm text-[var(--theme)]" onClick={onSelectAll}>
              {allSelected ? t("clearSelection") : t("selectAll")}
            </button>
          </div>
          <div className="space-y-2">
            {columns.map((column) => (
              <label key={column.id} className="flex items-center gap-2 text-sm text-zinc-700">
                <input
                  type="checkbox"
                  checked={selected.includes(column.id)}
                  onChange={() => onToggle(column.id)}
                />
                {column.label}
              </label>
            ))}
          </div>
          {error ? <p className="text-sm text-rose-500">{error}</p> : null}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="brand" onClick={onPdf}>
              {t("pdf")}
            </Button>
            <Button type="button" variant="outline" onClick={onExcel}>
              {t("excel")}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
