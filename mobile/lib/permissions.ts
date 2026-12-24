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
};

export const permissionCatalog: { id: string; label: string; actions: PermissionAction[] }[] = [
  { id: "dashboard", label: "Dashboard", actions: ["view"] },
  { id: "profit", label: "Profit", actions: ["view"] },
  { id: "view-others", label: "View others' records", actions: ["view"] },
  { id: "products", label: "Products", actions: [...permissionActions] },
  { id: "adjustment", label: "Adjustment", actions: [...permissionActions] },
  { id: "production", label: "Production", actions: [...permissionActions] },
  { id: "quotations", label: "Quotations", actions: [...permissionActions] },
  { id: "purchases", label: "Purchases", actions: [...permissionActions] },
  { id: "purchase-return", label: "Purchase return", actions: [...permissionActions] },
  { id: "sales", label: "Sales", actions: [...permissionActions] },
  { id: "sales-return", label: "Sales return", actions: [...permissionActions] },
  { id: "transfer", label: "Transfer", actions: [...permissionActions] },
  { id: "expenses", label: "Expenses", actions: [...permissionActions] },
  { id: "accounting", label: "Accounting", actions: [...permissionActions] },
  { id: "people", label: "People", actions: [...permissionActions] },
  { id: "hrm", label: "HRM", actions: [...permissionActions] },
  { id: "user-role", label: "User role", actions: [...permissionActions] },
  { id: "unit", label: "Measurement unit", actions: [...permissionActions] },
  { id: "currency", label: "Currency", actions: [...permissionActions] },
  { id: "setting", label: "Setting", actions: [...permissionActions] },
  { id: "store", label: "Store", actions: [...permissionActions] },
  { id: "sms", label: "SMS marketing", actions: ["view", "create"] },
  { id: "reports", label: "Reports", actions: [...permissionActions] },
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
