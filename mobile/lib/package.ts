import { useMemo } from "react";
import type { PackageModule } from "@/lib/api";
import { useEntitlements } from "@/lib/queries";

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
 * What the stock's package allows. Everything is open when the stock has no package or the
 * package could not be read; the API still refuses anything the package leaves out.
 */
export function usePackage() {
  const query = useEntitlements();
  const data = query.data;
  return useMemo(() => {
    const restricted = Boolean(data?.restricted);
    const modules = new Set(data?.modules ?? []);
    return {
      ready: !query.isPending,
      restricted,
      expired: Boolean(data?.expired),
      packageName: data?.packageName ?? null,
      expiresAt: data?.expiresAt ?? null,
      has: (module: PackageModule | null) => !restricted || !module || modules.has(module),
    };
  }, [data, query.isPending]);
}
