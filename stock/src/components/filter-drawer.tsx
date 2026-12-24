"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAppearance } from "@/lib/appearance";

export function FilterDrawer({
  open,
  title,
  onClose,
  onFilter,
  onReset,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onFilter: () => void;
  onReset: () => void;
  children: ReactNode;
}) {
  const { t } = useAppearance();
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="right" className="flex h-full w-full max-w-sm flex-col gap-0 p-0">
        <SheetHeader className="border-b border-[#eee]">
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {children}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="brand" onClick={onFilter}>
              {t("filter")}
            </Button>
            <Button type="button" variant="outline" onClick={onReset}>
              {t("reset")}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export const drawerFieldClass = "mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-sm text-[#222] outline-none focus:border-[#b9cdfb]";
