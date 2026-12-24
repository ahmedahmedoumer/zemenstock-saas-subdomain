import { useMemo } from "react";
import type { PackageModule } from "@/lib/api";
import { roleAllows } from "@/lib/permissions";
import { useAccess, useEntitlements } from "@/lib/queries";

export const moduleLabels: Record<PackageModule, string> = {
  products: "Products",
  store: "Store",
  adjustment: "Adjustment",
  production: "Production",
  quotations: "Quotations",
  purchases: "Purchases",
  sales: "Sales",
  "sales-return": "Sales return",
  "purchase-return": "Purchases return",
  transfer: "Transfer",
  expenses: "Expenses",
  accounting: "Accounting",
  people: "People",
  hrm: "HRM",
  sms: "SMS marketing",
  reports: "Reports",
  ai: "AI assistant",
};

/** The package module behind each list under More. */
const recordModules: Record<string, PackageModule> = {
  store: "store",
  adjustments: "adjustment",
  quotations: "quotations",
  transfers: "transfer",
  "sale-returns": "sales-return",
  "purchase-returns": "purchase-return",
  accounting: "accounting",
  hrm: "hrm",
  sms: "sms",
};

export function recordModule(kind: string | undefined): PackageModule | null {
  return kind ? (recordModules[kind] ?? null) : null;
}

/**
 * What the stock's package and the person's role allow together. Everything is open when neither
 * could be read; the API still refuses anything they leave out.
 */
export function usePackage() {
  const query = useEntitlements();
  const access = useAccess().data;
  const data = query.data;
  return useMemo(() => {
    const restricted = Boolean(data?.restricted);
    const modules = new Set(data?.modules ?? []);
    const included = (module: PackageModule | null) => !restricted || !module || modules.has(module);
    // The assistant has no permission of its own.
    const inRole = (module: PackageModule | null) => !module || module === "ai" || roleAllows(access, module, "open");
    return {
      ready: !query.isPending,
      restricted,
      expired: Boolean(data?.expired),
      packageName: data?.packageName ?? null,
      expiresAt: data?.expiresAt ?? null,
      included,
      has: (module: PackageModule | null) => included(module) && inRole(module),
    };
  }, [access, data, query.isPending]);
}
