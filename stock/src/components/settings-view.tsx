"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, type ComponentType } from "react";
import { PageSkeleton } from "@/components/portal-skeleton";
import { useAccess } from "@/lib/access";
import { useT } from "@/lib/appearance";
import { isTelegramPath, scopeTelegramHref } from "@/lib/telegram";

const loading = () => <PageSkeleton />;

/** Each tab is a download of its own and reads only its own data. The address says which one is open. */
const tabs: { id: string; key: string; module: string; Tab: ComponentType }[] = [
  { id: "system", key: "systemSetting", module: "setting", Tab: dynamic(() => import("./settings/system-tab").then((mod) => mod.SystemTab), { loading }) },
  { id: "permissions", key: "groupPermission", module: "user-role", Tab: dynamic(() => import("./settings/permission-tab").then((mod) => mod.PermissionTab), { loading }) },
  { id: "warehouse", key: "warehouse", module: "setting", Tab: dynamic(() => import("./settings/warehouse-tab").then((mod) => mod.WarehouseTab), { loading }) },
  { id: "currency", key: "currency", module: "currency", Tab: dynamic(() => import("./settings/currency-tab").then((mod) => mod.CurrencyTab), { loading }) },
  { id: "language", key: "language", module: "setting", Tab: dynamic(() => import("./settings/language-tab").then((mod) => mod.LanguageTab), { loading }) },
  { id: "telegram", key: "telegramNotification", module: "setting", Tab: dynamic(() => import("./settings/telegram-tab").then((mod) => mod.TelegramTab), { loading }) },
];

export function SettingsView() {
  const access = useAccess();
  const t = useT();
  const telegram = isTelegramPath(usePathname());
  const requested = useSearchParams().get("tab");
  const visible = useMemo(() => tabs.filter((item) => access.canOpen(item.module)), [access]);
  const current = visible.find((item) => item.id === requested) ?? visible[0];
  if (!current) return null;

  return (
    <div className="flex flex-col gap-4">
      <nav className={telegram ? "-mx-3 flex gap-2 overflow-x-auto px-3 pb-1" : "w-full shrink-0 overflow-hidden rounded-lg border border-[#ececec] bg-white md:hidden"}>
        {visible.map((item) => {
          const active = item === current;
          return (
            <Link
              key={item.id}
              href={scopeTelegramHref(`/settings?tab=${item.id}`)}
              replace
              aria-current={active ? "page" : undefined}
              className={
                telegram
                  ? `shrink-0 rounded-full px-3 py-2 text-sm whitespace-nowrap ${
                      active ? "bg-[var(--theme)] font-medium text-white" : "border border-[#ececec] bg-white text-[#4a4a4a]"
                    }`
                  : `block w-full border-l-4 px-4 py-3 text-left text-sm ${
                      active
                        ? "border-l-[var(--theme)] bg-[color-mix(in_srgb,var(--theme)_12%,white)] font-medium text-[var(--theme)]"
                        : "border-l-transparent text-[#4a4a4a] hover:bg-[#fafafa]"
                    }`
              }
            >
              {t(item.key)}
            </Link>
          );
        })}
      </nav>
      <div className="min-w-0 flex-1">
        <current.Tab />
      </div>
    </div>
  );
}
