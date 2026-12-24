export const appFonts = [
  { id: "nunito", label: "Nunito" },
  { id: "system", label: "System" },
  { id: "serif", label: "Serif" },
] as const;

export type AppFont = (typeof appFonts)[number]["id"];

export type SystemSettings = {
  company: string;
  phone: string;
  email: string;
  address: string;
  footer: string;
  logo: string;
  sidebarText: string;
  sidebarBg: string;
  theme: string;
  font: AppFont;
};

export const settingsEvent = "zemen-settings";

export type Currency = {
  id: string;
  code: string;
  name: string;
  symbol: string;
  isDefault: boolean;
};

export const permissionActions = ["view", "create", "edit", "delete"] as const;

export type PermissionAction = (typeof permissionActions)[number];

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

export type TelegramChat = {
  id: string;
  name: string;
  chatId: string;
  enabled: boolean;
};

export type TelegramSettings = {
  botToken: string;
  chats: TelegramChat[];
};

const systemKey = "zemen-system-settings";
const currencyKey = "zemen-currencies";
const unitKey = "zemen-units";
const groupKey = "zemen-permission-groups";
export const permissionsEvent = "zemen-permissions";
const telegramKey = "zemen-telegram";

export type StockUnit = { name: string; shortName: string };

const defaultUnits: StockUnit[] = [
  { name: "Piece", shortName: "pc" },
  { name: "Box", shortName: "box" },
  { name: "Strip", shortName: "strip" },
  { name: "Bottle", shortName: "btl" },
  { name: "Pack", shortName: "pk" },
  { name: "Kg", shortName: "kg" },
  { name: "Liter", shortName: "l" },
];

export const defaultSystemSettings: SystemSettings = {
  company: "Zemen Stock",
  phone: "",
  email: "",
  address: "",
  footer: "",
  logo: "",
  sidebarText: "#4a4a4a",
  sidebarBg: "#ffffff",
  theme: "#7c5cfc",
  font: "nunito",
};

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function readSystemSettings(): SystemSettings {
  const stored = read<Partial<Omit<SystemSettings, "font">> & { font?: string }>(systemKey, {});
  const storedFont = stored.font === "geist" ? "nunito" : stored.font;
  const font: AppFont = appFonts.some((item) => item.id === storedFont) ? (storedFont as AppFont) : defaultSystemSettings.font;
  return { ...defaultSystemSettings, ...stored, font };
}

export function saveSystemSettings(value: SystemSettings) {
  write(systemKey, value);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(settingsEvent));
}

export function readCurrencies(): Currency[] {
  return read(currencyKey, [
    { id: "usd", code: "USD", name: "US Dollar", symbol: "$", isDefault: true },
  ]);
}

export function saveCurrencies(value: Currency[]) {
  write(currencyKey, value);
}

export function readUnits() {
  const stored = read<unknown>(unitKey, defaultUnits);
  if (!Array.isArray(stored) || !stored.length) return defaultUnits;
  const units = stored.map(normalizeUnit).filter((unit): unit is StockUnit => Boolean(unit));
  return units.length ? units : defaultUnits;
}

export function saveUnits(value: StockUnit[]) {
  write(unitKey, value);
}

export function matchUnit(units: StockUnit[], value: string) {
  const needle = value.trim().toLowerCase();
  return units.find((unit) => unit.shortName.toLowerCase() === needle || unit.name.toLowerCase() === needle);
}

function normalizeUnit(value: unknown): StockUnit | null {
  if (typeof value === "string") {
    const name = value.trim();
    if (!name) return null;
    const known = defaultUnits.find((unit) => unit.name.toLowerCase() === name.toLowerCase() || unit.shortName === name.toLowerCase());
    return known ?? { name, shortName: name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "pc" };
  }
  if (!value || typeof value !== "object") return null;
  const record = value as { name?: unknown; shortName?: unknown };
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const shortName = typeof record.shortName === "string" ? record.shortName.trim().toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  if (!name || !shortName) return null;
  return { name, shortName };
}

export function readPermissionGroups(): PermissionGroup[] {
  const cashier = blankPermissions(false);
  for (const id of ["sales", "sales-return", "purchases", "purchase-return", "people"]) {
    cashier[id] = { view: true, create: true, edit: false, delete: false };
  }
  const fallback: PermissionGroup[] = [
    { id: "admin", name: "Admin", description: "Full access to every part of the stock system.", permissions: blankPermissions(true) },
    { id: "cashier", name: "Cashier", description: "Sales, purchases, returns, and the people those documents use.", permissions: cashier },
  ];
  const stored = read<Array<PermissionGroup & { access?: Record<string, boolean> }>>(groupKey, fallback);
  const groups = stored.map((group) => {
    if (group.id === "admin") return fallback[0];
    const permissions = group.id === "cashier" ? { ...cashier } : blankPermissions(false);
    if (group.permissions) {
      for (const item of permissionCatalog) {
        const current = group.permissions[item.id];
        if (current) {
          permissions[item.id] = {
            view: item.actions.includes("view") && Boolean(current.view),
            create: item.actions.includes("create") && Boolean(current.create),
            edit: item.actions.includes("edit") && Boolean(current.edit),
            delete: item.actions.includes("delete") && Boolean(current.delete),
          };
        }
      }
    }
    return {
      id: group.id,
      name: group.name,
      description: group.description || "No description",
      permissions,
    };
  });
  if (!groups.some((group) => group.id === "admin")) groups.unshift(fallback[0]);
  return groups;
}

export function savePermissionGroups(value: PermissionGroup[]) {
  const admin = readPermissionGroups().find((group) => group.id === "admin");
  const next = value.some((group) => group.id === "admin") ? value : admin ? [admin, ...value] : value;
  write(
    groupKey,
    next.map((group) => (group.id === "admin" && admin ? admin : group)),
  );
  if (typeof window !== "undefined") window.dispatchEvent(new Event(permissionsEvent));
}

export function readTelegramSettings(): TelegramSettings {
  const stored = read<Partial<TelegramSettings>>(telegramKey, {});
  return {
    botToken: stored.botToken ?? "",
    chats: Array.isArray(stored.chats) ? stored.chats : [],
  };
}

export function saveTelegramSettings(value: TelegramSettings) {
  write(telegramKey, value);
}
