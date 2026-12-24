"use client";

import { useEffect, useRef, type ReactNode } from "react";

function labelTables(root: ParentNode) {
  root.querySelectorAll("table").forEach((table) => {
    const heads = [...table.querySelectorAll("thead th")].map((cell) => cell.textContent?.trim() ?? "");
    table.querySelectorAll("tbody tr, tfoot tr").forEach((row) => {
      [...row.children].forEach((cell, index) => {
        if (!(cell instanceof HTMLTableCellElement) || cell.colSpan > 1) return;
        const label = heads[index] ?? "";
        if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
      });
    });
  });
}

export function ResponsiveTables({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const label = () => labelTables(root);
    label();
    const observer = new MutationObserver(label);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="min-w-0">
      {children}
    </div>
  );
}
