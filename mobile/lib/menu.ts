import type { PackageModule } from "@/lib/api";
import { tr } from "@/lib/i18n-text";
import { usePackage } from "@/lib/package";
import { storefrontEnabled } from "@/lib/storefront";

type Href = "/more/people" | "/expenses" | "/reports" | "/settings" | "/sync" | "/more/hrm" | `/more/records/${string}`;
export type Tile = { href: Href; title: string; ios: string; android: string; color: string; module?: PackageModule };
export type Section = { title: string; tiles: Tile[] };

const sections: Section[] = [
  {
    get title() { return tr("Stock"); },
    tiles: [
      { href: "/more/records/sale-returns", get title() { return tr("Sales returns"); }, ios: "arrow.uturn.backward", android: "undo", color: "#e39b2b", module: "sales-return" },
      { href: "/more/records/purchase-returns", get title() { return tr("Purchase returns"); }, ios: "arrow.uturn.forward", android: "redo", color: "#7c5cfc", module: "purchase-return" },
      { href: "/more/records/adjustments", get title() { return tr("Adjustments"); }, ios: "slider.horizontal.3", android: "tune", color: "#3b82f6", module: "adjustment" },
      { href: "/more/records/transfers", get title() { return tr("Transfers"); }, ios: "arrow.left.arrow.right", android: "swap_horiz", color: "#22a35a", module: "transfer" },
      { href: "/more/records/quotations", get title() { return tr("Quotations"); }, ios: "doc.plaintext.fill", android: "request_quote", color: "#e39b2b", module: "quotations" },
    ],
  },
  {
    get title() { return tr("Money"); },
    tiles: [
      { href: "/expenses", get title() { return tr("Expenses"); }, ios: "creditcard.fill", android: "receipt_long", color: "#ef5350", module: "expenses" },
      { href: "/more/records/accounting", get title() { return tr("Accounting"); }, ios: "building.columns.fill", android: "account_balance", color: "#3b82f6", module: "accounting" },
      { href: "/reports", get title() { return tr("Reports"); }, ios: "chart.pie.fill", android: "analytics", color: "#3b82f6", module: "reports" },
    ],
  },
  {
    get title() { return tr("People & team"); },
    tiles: [
      { href: "/more/people", get title() { return tr("People"); }, ios: "person.2.fill", android: "group", color: "#22a35a", module: "people" },
      { href: "/more/hrm", get title() { return tr("HRM"); }, ios: "person.text.rectangle.fill", android: "badge", color: "#7c5cfc", module: "hrm" },
    ],
  },
  {
    get title() { return tr("Channels"); },
    tiles: [
      { href: "/more/records/store", get title() { return tr("Store"); }, ios: "storefront.fill", android: "storefront", color: "#7c5cfc", module: "store" },
      { href: "/more/records/sms", get title() { return tr("SMS"); }, ios: "message.fill", android: "sms", color: "#e39b2b", module: "sms" },
    ],
  },
  {
    get title() { return tr("App"); },
    tiles: [
      { href: "/sync", get title() { return tr("Sync"); }, ios: "arrow.triangle.2.circlepath", android: "sync", color: "#3b82f6" },
      { href: "/settings", get title() { return tr("Settings"); }, ios: "gearshape.fill", android: "settings", color: "#6b7280" },
    ],
  },
];

/** The pages beyond the main tabs that the package and the role open. */
export function useMenu(): Section[] {
  const pack = usePackage();
  return sections
    .map((section) => ({
      title: section.title,
      tiles: section.tiles.filter((tile) => (tile.module !== "store" || storefrontEnabled()) && pack.has(tile.module ?? null)),
    }))
    .filter((section) => section.tiles.length > 0);
}
