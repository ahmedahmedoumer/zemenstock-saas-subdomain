export const PACKAGE_MODULES = [
  { id: 'products', label: 'Products' },
  { id: 'store', label: 'Store' },
  { id: 'adjustment', label: 'Adjustment' },
  { id: 'production', label: 'Production' },
  { id: 'quotations', label: 'Quotations' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'sales', label: 'Sales' },
  { id: 'sales-return', label: 'Sales return' },
  { id: 'purchase-return', label: 'Purchases return' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'accounting', label: 'Accounting' },
  { id: 'people', label: 'People' },
  { id: 'hrm', label: 'HRM' },
  { id: 'sms', label: 'SMS marketing' },
  { id: 'reports', label: 'Reports' },
  { id: 'ai', label: 'AI assistant' },
] as const;

export type PackageModule = (typeof PACKAGE_MODULES)[number]['id'];

export const ALL_MODULES: PackageModule[] = PACKAGE_MODULES.map((item) => item.id);

export function moduleLabel(id: PackageModule) {
  return PACKAGE_MODULES.find((item) => item.id === id)?.label ?? id;
}

/** A package saved before modules existed has no list, which means every module. */
export function readModules(value: unknown): PackageModule[] {
  if (!Array.isArray(value)) return [...ALL_MODULES];
  return ALL_MODULES.filter((id) => value.includes(id));
}
