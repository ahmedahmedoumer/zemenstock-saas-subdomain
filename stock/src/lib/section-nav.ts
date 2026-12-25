import { toAppPath } from "@/lib/telegram";

export type SectionLink = {
  /** i18n catalog key */
  key: string;
  href?: string;
  icon?: string;
  children?: SectionLink[];
};

export function sectionIcon(node: SectionLink) {
  if (node.icon) return node.icon;
  const key = node.key.toLowerCase();
  if (key.startsWith("create") || key.startsWith("add") || key.includes("new")) return "i-Add-File";
  if (key.startsWith("list") || key.startsWith("all")) return "i-Files";
  if (key.includes("label") || key.includes("barcode")) return "i-Bar-Code";
  if (key.includes("categor")) return "i-Duplicate-Layer";
  if (key.includes("brand")) return "i-Bookmark";
  if (key === "unit") return "i-Scale";
  if (key.includes("permission")) return "i-Key";
  if (key.includes("warehouse")) return "i-Clothing-Store";
  if (key.includes("profit")) return "i-Line-Chart";
  if (key.includes("currency")) return "i-Dollar-Sign";
  if (key.includes("telegram") || key.includes("sms") || key.includes("language")) return "i-Mail";
  if (key.includes("setting") || key.includes("system")) return "i-Data-Settings";
  if (key.includes("customerScreen") || key === "pos") return "i-Cash-Register";
  if (key.includes("customer") || key.includes("supplier") || key.includes("user")) return "i-Administrator";
  if (key.includes("alert")) return "i-Bell";
  if (key.includes("stock")) return "i-Bar-Chart";
  if (key.includes("sale")) return "i-Full-Cart";
  if (key.includes("purchase")) return "i-Receipt";
  if (key.includes("payment")) return "i-Credit-Card";
  if (key.includes("order")) return "i-Receipt-4";
  if (key.includes("collection")) return "i-Folder-WithDocument";
  if (key.includes("attendance") || key.includes("leave")) return "i-Clock";
  if (key.includes("payroll") || key.includes("payslip")) return "i-Financial";
  return "i-Files";
}

export const productSections: SectionLink[] = [
  { key: "createProduct", href: "/products/new" },
  { key: "listProducts", href: "/products" },
  { key: "printLabels", href: "/products/labels" },
  { key: "category", href: "/products/options?tab=categories" },
  { key: "brand", href: "/products/options?tab=brands" },
  { key: "unit", href: "/products/options?tab=units" },
];

const listCreate = (
  href: string,
  createKey: string,
  listKey: string,
  extra: SectionLink[] = [],
  createHref = `${href}/new`,
): SectionLink[] => [
  { key: createKey, href: createHref },
  { key: listKey, href },
  ...extra,
];

export const hrmSections: SectionLink[] = [
  { key: "createAttendance", href: "/hrm/attendance/new" },
  { key: "listAttendance", href: "/hrm/attendance" },
  { key: "attendanceReport", href: "/hrm/attendance/report" },
  { key: "createLeave", href: "/hrm/leave/new" },
  { key: "listLeave", href: "/hrm/leave" },
  { key: "leaveReport", href: "/hrm/leave/report" },
  { key: "createPayroll", href: "/hrm/payroll/new" },
  { key: "listPayroll", href: "/hrm/payroll" },
  { key: "payslips", href: "/hrm/payroll/payslips" },
  { key: "payrollReport", href: "/hrm/payroll/report" },
];

export const storeSections: SectionLink[] = [
  { key: "createCollection", href: "/store/collections/new" },
  { key: "listCollections", href: "/store/collections" },
  { key: "orders", href: "/store/orders" },
  { key: "onlineStore", href: "/store" },
];

export const productionSections: SectionLink[] = [
  { key: "createProduction", href: "/production/new" },
  { key: "listProductions", href: "/production" },
  { key: "createRecipe", href: "/production/recipes/new", icon: "i-Chemical" },
  { key: "listRecipes", href: "/production/recipes", icon: "i-Chemical-2" },
  { key: "productionReport", href: "/production/report", icon: "i-Line-Chart" },
];

export const sectionMenus: Record<string, SectionLink[]> = {
  "/products": productSections,
  "/store": storeSections,
  "/adjustment": listCreate("/adjustment", "createAdjustment", "listAdjustments"),
  "/production": productionSections,
  "/quotations": listCreate("/quotations", "createQuotation", "listQuotations"),
  "/purchases": listCreate("/purchases", "createPurchase", "listPurchases"),
  "/sales": [
    { key: "createSale", href: "/sales/new" },
    { key: "listSales", href: "/sales" },
    { key: "createDraft", href: "/sales/drafts/new" },
    { key: "listDrafts", href: "/sales/drafts" },
    { key: "pos", href: "/pos" },
    { key: "customerScreen", href: "/pos/customer" },
    { key: "payments", href: "/sales-payments" },
  ],
  "/sales-return": listCreate("/sales-return", "createSalesReturn", "listSalesReturns"),
  "/purchases-return": listCreate("/purchases-return", "createPurchaseReturn", "listPurchaseReturns"),
  "/transfer": listCreate("/transfer", "createTransfer", "listTransfers"),
  "/expenses": listCreate("/expenses", "createExpense", "listExpenses", [{ key: "expenseCategories", href: "/expenses/categories" }]),
  "/accounting": listCreate("/accounting", "createAccounting", "listAccounting", [], "/accounting?action=create"),
  "/people": [
    { key: "suppliers", href: "/people?role=supplier" },
    { key: "customers", href: "/people?role=customer" },
    { key: "users", href: "/people?role=user" },
  ],
  "/hrm": hrmSections,
  "/settings": [
    { key: "systemSetting", href: "/settings?tab=system" },
    { key: "groupPermission", href: "/settings?tab=permissions" },
    { key: "createPermission", href: "/settings/permissions/new" },
    { key: "warehouse", href: "/settings?tab=warehouse" },
    { key: "currency", href: "/settings?tab=currency" },
    { key: "manageLanguage", href: "/settings?tab=language" },
    { key: "telegramNotification", href: "/settings?tab=telegram" },
  ],
  "/reports": [
    { key: "paymentReport", href: "/reports/pay-purchase" },
    {
      key: "payments",
      children: [
        { key: "purchases", href: "/reports/pay-purchase" },
        { key: "sales", href: "/reports/pay-sale" },
        { key: "salesReturn", href: "/reports/pay-sale-return" },
        { key: "purchasesReturn", href: "/reports/pay-purchase-return" },
      ],
    },
    { key: "profitAndLoss", href: "/reports/profit" },
    { key: "quantityAlerts", href: "/reports/alerts" },
    { key: "warehouse", href: "/reports/warehouse" },
    { key: "stock", href: "/reports/stock" },
    { key: "productReport", href: "/reports/product" },
    { key: "sales", href: "/reports/sale" },
    { key: "productSalesReport", href: "/reports/product-sales" },
    { key: "purchases", href: "/reports/purchase" },
    { key: "productPurchasesReport", href: "/reports/product-purchases" },
    { key: "expiredProductsReport", href: "/reports/expired" },
    { key: "customers", href: "/reports/customer" },
    { key: "suppliers", href: "/reports/supplier" },
    { key: "topSellingProducts", href: "/reports/top-products" },
    { key: "bestCustomers", href: "/reports/best-customers" },
    { key: "attendanceReport", href: "/hrm/attendance/report" },
    { key: "leaveReport", href: "/hrm/leave/report" },
    { key: "payrollReport", href: "/hrm/payroll/report" },
  ],
};

export function childNav(href: string) {
  const nodes = sectionMenus[href.split("?")[0]];
  return nodes?.length ? nodes : undefined;
}

export function sectionLabel(key: string, translate: (key: string) => string) {
  const value = translate(key);
  return value === key ? key : value;
}

function flatten(nodes: SectionLink[]): SectionLink[] {
  return nodes.flatMap((node) => [...(node.href ? [node] : []), ...flatten(node.children ?? [])]);
}

/** The child link that is open, or the nearest one when the address carries more, such as a chosen filter. */
export function currentLink(nodes: SectionLink[], pathname: string, search: string) {
  const links = flatten(nodes);
  return links.find((node) => linkActive(node.href!, pathname, search)) ?? links.find((node) => node.href === toAppPath(pathname));
}

export function linkActive(href: string, pathname: string, search: string) {
  pathname = toAppPath(pathname);
  const [path, query = ""] = href.split("?");
  if (pathname !== path && !(path === "/store/orders" && pathname.startsWith("/store/orders/"))) return false;
  const wanted = new URLSearchParams(query);
  const current = new URLSearchParams(search);
  const wantedKeys = [...wanted.keys()];
  if (!wantedKeys.length) return [...current.keys()].length === 0;
  for (const [key, value] of wanted) {
    if (current.get(key) !== value) return false;
  }
  return true;
}
