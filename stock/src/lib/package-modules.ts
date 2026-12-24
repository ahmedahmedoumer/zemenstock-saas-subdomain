/** The modules a package can switch on or off. The ids match the API and the role permissions. */
export const packageModules = [
  { id: "products", label: "Products" },
  { id: "store", label: "Store" },
  { id: "adjustment", label: "Adjustment" },
  { id: "production", label: "Production" },
  { id: "quotations", label: "Quotations" },
  { id: "purchases", label: "Purchases" },
  { id: "sales", label: "Sales" },
  { id: "sales-return", label: "Sales return" },
  { id: "purchase-return", label: "Purchases return" },
  { id: "transfer", label: "Transfer" },
  { id: "expenses", label: "Expenses" },
  { id: "accounting", label: "Accounting" },
  { id: "people", label: "People" },
  { id: "hrm", label: "HRM" },
  { id: "sms", label: "SMS marketing" },
  { id: "reports", label: "Reports" },
  { id: "ai", label: "AI assistant" },
] as const;

export const allPackageModules: string[] = packageModules.map((item) => item.id);

/** A package saved before modules existed has no list, which means every module. */
export function readPackageModules(value: unknown): string[] {
  if (!Array.isArray(value)) return [...allPackageModules];
  return allPackageModules.filter((id) => value.includes(id));
}

export function isPackageModule(id: string) {
  return allPackageModules.includes(id);
}
