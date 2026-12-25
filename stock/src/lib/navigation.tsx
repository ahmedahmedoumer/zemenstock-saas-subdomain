import { storefrontEnabled } from "@/lib/storefront";
import { toAppPath } from "@/lib/telegram";

export type NavItem = {
  href: string;
  label: string;
  icon: string;
  modules: string[];
};

export const mobileTabs: NavItem[] = [
  { href: "/", label: "Dashboard", icon: "i-Bar-Chart", modules: ["dashboard"] },
  { href: "/products", label: "Products", icon: "i-Library-2", modules: ["products"] },
  { href: "/sales", label: "Sales", icon: "i-Full-Cart", modules: ["sales"] },
  { href: "/purchases", label: "Purchases", icon: "i-Receipt", modules: ["purchases"] },
];

/** The first eight are the ones a computer shows without scrolling. */
export const primaryNav: NavItem[] = [
  { href: "/", label: "Dashboard", icon: "i-Bar-Chart", modules: ["dashboard"] },
  { href: "/products", label: "Products", icon: "i-Library-2", modules: ["products"] },
  { href: "/adjustment", label: "Adjustment", icon: "i-Edit-Map", modules: ["adjustment"] },
  { href: "/purchases", label: "Purchases", icon: "i-Receipt", modules: ["purchases"] },
  { href: "/sales", label: "Sales", icon: "i-Full-Cart", modules: ["sales"] },
  { href: "/sales-return", label: "Sales Return", icon: "i-Right", modules: ["sales-return"] },
  { href: "/purchases-return", label: "Purchases Return", icon: "i-Left", modules: ["purchase-return"] },
  { href: "/transfer", label: "Transfer", icon: "i-Back", modules: ["transfer"] },
  { href: "/quotations", label: "Quotations", icon: "i-Checkout-Basket", modules: ["quotations"] },
  { href: "/production", label: "Production", icon: "i-Factory", modules: ["production"] },
  { href: "/store", label: "Store", icon: "i-Clothing-Store", modules: ["store"] },
  { href: "/expenses", label: "Expenses", icon: "i-Wallet", modules: ["expenses"] },
  { href: "/accounting", label: "Accounting", icon: "i-Financial", modules: ["accounting"] },
  { href: "/people?role=supplier", label: "People", icon: "i-Business-Mens", modules: ["people"] },
  { href: "/hrm", label: "HRM", icon: "i-Clock", modules: ["hrm"] },
  { href: "/settings", label: "Settings", icon: "i-Data-Settings", modules: ["setting", "user-role", "currency"] },
  { href: "/sms", label: "SMS marketing", icon: "i-Mail", modules: ["sms"] },
  { href: "/reports", label: "Reports", icon: "i-Line-Chart", modules: ["reports"] },
];

export function visiblePrimaryNav() {
  return storefrontEnabled() ? primaryNav : primaryNav.filter((item) => item.href !== "/store");
}

export function isNavActive(href: string, pathname: string) {
  const path = toAppPath(pathname);
  const base = href.split("?")[0];
  return base === "/" ? path === "/" : path === base || path.startsWith(`${base}/`);
}
