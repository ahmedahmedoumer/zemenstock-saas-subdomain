import { tr } from "@/lib/i18n-text";
export const permissionActions = ["view", "create", "edit", "delete"] as const;

export type PermissionAction = (typeof permissionActions)[number];

export type PermissionFlags = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
};

export type PermissionMap = Record<string, PermissionFlags>;

export type PermissionGroup = {
  id: string;
  name: string;
  description: string;
  permissions: PermissionMap;
  /** Admin and Cashier come with every stock and cannot be deleted. */
  builtIn?: boolean;
};

export const permissionCatalog: { id: string; label: string; actions: PermissionAction[] }[] = [
  { id: "dashboard", get label() { return tr("Dashboard"); }, actions: ["view"] },
  { id: "profit", get label() { return tr("Profit"); }, actions: ["view"] },
  { id: "view-others", get label() { return tr("View others' records"); }, actions: ["view"] },
  { id: "products", get label() { return tr("Products"); }, actions: [...permissionActions] },
  { id: "adjustment", get label() { return tr("Adjustment"); }, actions: [...permissionActions] },
  { id: "production", get label() { return tr("Production"); }, actions: [...permissionActions] },
  { id: "quotations", get label() { return tr("Quotations"); }, actions: [...permissionActions] },
  { id: "purchases", get label() { return tr("Purchases"); }, actions: [...permissionActions] },
  { id: "purchase-return", get label() { return tr("Purchase return"); }, actions: [...permissionActions] },
  { id: "sales", get label() { return tr("Sales"); }, actions: [...permissionActions] },
  { id: "sales-return", get label() { return tr("Sales return"); }, actions: [...permissionActions] },
  { id: "transfer", get label() { return tr("Transfer"); }, actions: [...permissionActions] },
  { id: "expenses", get label() { return tr("Expenses"); }, actions: [...permissionActions] },
  { id: "accounting", get label() { return tr("Accounting"); }, actions: [...permissionActions] },
  { id: "people", get label() { return tr("People"); }, actions: [...permissionActions] },
  { id: "hrm", get label() { return tr("HRM"); }, actions: [...permissionActions] },
  { id: "user-role", get label() { return tr("User role"); }, actions: [...permissionActions] },
  { id: "unit", get label() { return tr("Measurement unit"); }, actions: [...permissionActions] },
  { id: "currency", get label() { return tr("Currency"); }, actions: [...permissionActions] },
  { id: "setting", get label() { return tr("Setting"); }, actions: [...permissionActions] },
  { id: "store", get label() { return tr("Store"); }, actions: [...permissionActions] },
  { id: "sms", get label() { return tr("SMS marketing"); }, actions: ["view", "create"] },
  { id: "reports", get label() { return tr("Reports"); }, actions: [...permissionActions] },
];

export function blankPermissions(allowed = false): PermissionMap {
  return Object.fromEntries(
    permissionCatalog.map((item) => [
      item.id,
      {
        view: allowed && item.actions.includes("view"),
        create: allowed && item.actions.includes("create"),
        edit: allowed && item.actions.includes("edit"),
        delete: allowed && item.actions.includes("delete"),
      },
    ]),
  );
}

export function normalizePermissions(value?: PermissionMap | null): PermissionMap {
  const base = blankPermissions(false);
  if (!value) return base;
  for (const item of permissionCatalog) {
    const current = value[item.id];
    if (!current) continue;
    base[item.id] = {
      view: item.actions.includes("view") && Boolean(current.view),
      create: item.actions.includes("create") && Boolean(current.create),
      edit: item.actions.includes("edit") && Boolean(current.edit),
      delete: item.actions.includes("delete") && Boolean(current.delete),
    };
  }
  return base;
}

export function defaultPermissionGroups(): PermissionGroup[] {
  const cashier = blankPermissions(false);
  for (const id of ["sales", "sales-return", "purchases", "purchase-return", "people"]) {
    cashier[id] = { view: true, create: true, edit: false, delete: false };
  }
  return [
    {
      id: "admin",
      name: "Admin",
      description: "Full access to every part of the stock system.",
      permissions: blankPermissions(true),
    },
    {
      id: "cashier",
      name: "Cashier",
      description: "Sales, purchases, returns, and the people those documents use.",
      permissions: cashier,
    },
  ];
}

type AccessRules = { owner: boolean; permissions: PermissionMap };

/**
 * Whether a role allows an action. `open` passes with any action in the module, which is what shows
 * it in the menus. Null means the phone has never been able to ask, so the server decides later.
 */
export function roleAllows(access: AccessRules | null | undefined, module: string, action: PermissionAction | "open") {
  if (!access || access.owner) return true;
  const flags = access.permissions[module];
  if (!flags) return false;
  return action === "open" ? permissionActions.some((item) => flags[item]) : flags[action];
}
