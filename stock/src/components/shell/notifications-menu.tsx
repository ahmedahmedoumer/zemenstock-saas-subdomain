"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { HeaderButton } from "@/components/shell/header-button";
import { useAccess } from "@/lib/access";
import { money } from "@/lib/api";
import { useT } from "@/lib/appearance";
import { useAdjustments, useLowStock, useProductions, usePurchasesPage, useSalesPage, useTransfers } from "@/lib/queries";
import { presetRange } from "@/lib/report-range";
import { useShell } from "@/stores/shell";

type Notice = { href: string; title: string; detail: string; at: number; alert?: boolean };

const time = (...dates: string[]) => dates.map((date) => Date.parse(date)).find(Boolean) ?? 0;

/** The bell counts products that are running out. The newest records are only read once it opens. */
export const NotificationsMenu = memo(function NotificationsMenu() {
  const t = useT();
  const access = useAccess();
  const root = useRef<HTMLDivElement>(null);
  const open = useShell((state) => state.popover === "notifications");
  const togglePopover = useShell((state) => state.togglePopover);
  const setPopover = useShell((state) => state.setPopover);
  const low = useLowStock(access.canOpen("products")).data?.length ?? 0;

  const toggle = useCallback(() => togglePopover("notifications"), [togglePopover]);
  const close = useCallback(() => setPopover(null), [setPopover]);

  useEffect(() => {
    if (!open) return;
    function outside(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) close();
    }
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [open, close]);

  return (
    <div ref={root} className="relative">
      <HeaderButton
        label={t("notifications")}
        expanded={open}
        onClick={toggle}
        badge={
          low ? (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-card bg-rose-600 px-1 text-[10px] font-bold text-white">
              {low > 99 ? "99+" : low}
            </span>
          ) : null
        }
      >
        <path d="M6 16V10a6 6 0 1 1 12 0v6l1.5 2H4.5L6 16z" />
        <path d="M10 19a2 2 0 0 0 4 0" />
      </HeaderButton>
      {open ? <NoticeList onNavigate={close} /> : null}
    </div>
  );
});

function NoticeList({ onNavigate }: { onNavigate: () => void }) {
  const t = useT();
  const access = useAccess();
  // One short page of each list, not the whole history.
  const newest = useMemo(() => ({ page: 1, limit: 20 }), []);
  const recent = useMemo(() => ({ from: presetRange("month").from }), []);
  const lowStock = useLowStock(access.canOpen("products"));
  const sales = useSalesPage(newest, access.canOpen("sales"));
  const purchases = usePurchasesPage(newest, access.canOpen("purchases"));
  const productions = useProductions(access.canOpen("production"), recent);
  const adjustments = useAdjustments(recent, access.canOpen("adjustment"));
  const transfers = useTransfers(access.canOpen("transfer"), recent);
  const loading = [lowStock, sales, purchases, productions, adjustments, transfers].some((query) => query.isLoading);
  const canSell = access.can("sales", "create");

  const items = useMemo<Notice[]>(() => {
    // What the bell counts comes first. Newer sales must not push it out of the list.
    const alerts: Notice[] = (lowStock.data ?? []).slice(0, 50).map((row) => ({
        href: canSell
          ? `/sales/new?product=${encodeURIComponent(row.id)}${row.warehouseId ? `&warehouse=${encodeURIComponent(row.warehouseId)}` : ""}`
          : `/products/${row.id}`,
        title: row.name,
        detail: t(row.warehouseId ? "warehouseStockAlert" : "stockLeftAlert")
          .replace("{warehouse}", row.warehouseName ?? "")
          .replace("{qty}", String(row.qty))
          .replace("{alert}", String(row.alert)),
        at: time(row.updatedAt),
        alert: true,
      }));
    const all: Notice[] = [
      ...(sales.data?.items ?? []).map((sale) => ({
        href: `/sales/${sale.id}`,
        title: sale.reference,
        detail: `${t("sales")} · ${sale.partyName} · ${money(sale.grandTotal)}`,
        at: time(sale.createdAt, sale.date),
      })),
      ...(purchases.data?.items ?? []).map((purchase) => ({
        href: `/purchases/${purchase.id}`,
        title: purchase.reference,
        detail: `${t("purchases")} · ${purchase.partyName} · ${money(purchase.grandTotal)}`,
        at: time(purchase.createdAt, purchase.date),
      })),
      ...(productions.data ?? []).map((run) => ({
        href: `/production/${run.id}`,
        title: run.reference,
        detail: `${t("production")} · ${run.productName} · ${money(run.totalCost)}`,
        at: time(run.createdAt),
      })),
      ...(adjustments.data ?? []).map((adjustment) => ({
        href: `/adjustment/${adjustment.id}`,
        title: adjustment.reference,
        detail: `${t("adjustment")} · ${adjustment.warehouseName}`,
        at: time(adjustment.createdAt),
      })),
      ...(transfers.data ?? []).map((transfer) => ({
        href: "/transfer",
        title: transfer.reference,
        detail: `${t("transfer")} · ${transfer.fromWarehouseName} → ${transfer.toWarehouseName} · ${transfer.status}`,
        at: time(transfer.createdAt),
      })),
    ];
    return [...alerts, ...all.sort((left, right) => right.at - left.at).slice(0, 20)];
  }, [lowStock.data, sales.data, purchases.data, productions.data, adjustments.data, transfers.data, canSell, t]);

  return (
    <div className="pop-in absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-popover text-left text-popover-foreground shadow-xl">
      <p className="border-b border-border px-3 py-2 text-sm font-medium">{t("notifications")}</p>
      {items.length ? (
        <ul className="max-h-80 overflow-auto">
          {items.map((item, index) => (
            <li key={`${item.href}-${item.title}-${index}`}>
              <Link href={item.href} onClick={onNavigate} className="block px-3 py-2.5 transition-colors hover:bg-muted">
                <p className="text-sm font-medium">{item.title}</p>
                <p className={`text-xs ${item.alert ? "font-medium text-rose-600 dark:text-rose-400" : "text-muted-foreground"}`}>{item.detail}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-3 py-6 text-center text-sm text-muted-foreground">{loading ? t("loading") : t("noNotifications")}</p>
      )}
    </div>
  );
}
