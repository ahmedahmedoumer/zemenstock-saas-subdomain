import {
  getDashboard,
  getExpenses,
  getLedger,
  getPeople,
  getProducts,
  getPurchaseReturns,
  getPurchases,
  getSaleReturns,
  getSales,
  getStockSummary,
  getWarehouses,
  type NamedRecord,
  type Trade,
} from "@/lib/api";
import { money, prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { dayOf } from "@/lib/offline/context";
import { expenseWithin } from "@/lib/offline/dashboard";
import type { ReportFilters } from "@/lib/report-range";
import { isLowStock, quantityOf } from "@/lib/stock";

export type ReportId =
  | "profit"
  | "sale"
  | "purchase"
  | "sale-return"
  | "purchase-return"
  | "expense"
  | "payment"
  | "product"
  | "customer"
  | "supplier"
  | "warehouse"
  | "stock"
  | "alerts";

export type Report = {
  headers: string[];
  rows: { id: string; cells: string[] }[];
  /** Added up over all rows, as label and amount. */
  totals: [string, string][];
  note?: string;
};

/** A report from the records on this device, so it opens offline and counts changes not sent yet. */
export async function buildReport(id: ReportId, filters: ReportFilters): Promise<Report> {
  const { from, to, warehouseId } = filters;
  const inRange = (day: string) => day >= from && day <= to;
  const here = (row: { warehouseId?: string | null }) => !warehouseId || row.warehouseId === warehouseId;
  const trades = async (kind: "sale" | "purchase") =>
    (await (kind === "sale" ? getSales() : getPurchases())).filter((trade) => inRange(trade.date) && here(trade));
  const returns = async (kind: "sale" | "purchase") =>
    (await (kind === "sale" ? getSaleReturns() : getPurchaseReturns())).filter((row) => inRange(row.date ?? "") && here(row));

  switch (id) {
    case "profit": {
      const report = await getDashboard({ from, to, warehouseId: warehouseId || undefined });
      const lines: [string, number][] = [
        [tr("Sales"), report.sales],
        [tr("Purchases"), report.purchases],
        [tr("Sales return"), report.salesReturn],
        [tr("Purchases return"), report.purchasesReturn],
        [tr("Expenses"), report.expenses],
        [tr("Profit"), report.profit],
      ];
      return { headers: [tr("Name"), tr("Amount")], rows: lines.map(([label, value]) => ({ id: label, cells: [label, money(value)] })), totals: [] };
    }
    case "sale":
    case "purchase": {
      const rows = await trades(id);
      return {
        headers: [tr("Reference"), tr("Date"), id === "sale" ? tr("Customer") : tr("Supplier"), tr("Warehouse"), tr("Total"), tr("Paid"), tr("Due")],
        rows: rows.map((trade) => ({
          id: trade.id,
          cells: [trade.reference, prettyDay(trade.date), trade.partyName, trade.warehouseName, money(trade.grandTotal), money(trade.paidAmount), money(trade.due)],
        })),
        totals: [
          [tr("Total"), money(sum(rows, (trade) => trade.grandTotal))],
          [tr("Paid"), money(sum(rows, (trade) => trade.paidAmount))],
          [tr("Due"), money(sum(rows, (trade) => trade.due))],
        ],
      };
    }
    case "sale-return":
    case "purchase-return": {
      const rows: NamedRecord[] = await returns(id === "sale-return" ? "sale" : "purchase");
      return {
        headers: [tr("Reference"), tr("Date"), id === "sale-return" ? tr("Customer") : tr("Supplier"), tr("Warehouse"), tr("Total")],
        rows: rows.map((row) => ({
          id: row.id,
          cells: [row.reference ?? "", prettyDay(row.date), row.partyName ?? "", row.warehouseName ?? "", money(row.grandTotal ?? 0)],
        })),
        totals: [[tr("Total"), money(sum(rows, (row) => row.grandTotal ?? 0))]],
      };
    }
    case "expense": {
      const rows = (await getExpenses({ from, to, warehouseId: warehouseId || undefined })).map((expense) => ({
        ...expense,
        // Rent for a year counts only for the days that were asked for.
        share: expenseWithin(expense, from, to),
      }));
      return {
        headers: [tr("Reference"), tr("Date"), tr("Category"), tr("Warehouse"), tr("Amount")],
        rows: rows.map((row) => ({
          id: row.id,
          cells: [row.reference, row.date ? prettyDay(row.date) : `${prettyDay(row.startDate)} – ${prettyDay(row.endDate)}`, row.categoryName, row.warehouseName, money(row.share)],
        })),
        totals: [[tr("Total"), money(sum(rows, (row) => row.share))]],
      };
    }
    case "payment": {
      const rows = (await getLedger()).filter((row) => inRange(dayOf(row.createdAt)) && here(row));
      return {
        headers: [tr("Reference"), tr("Date"), tr("Name"), tr("Paid by"), tr("In"), tr("Out")],
        rows: rows.map((row) => ({
          id: row.id,
          cells: [
            row.reference,
            prettyDay(dayOf(row.createdAt)),
            row.partyName,
            row.method === "bank" ? (row.bankName ?? tr("Bank")) : tr("Cash"),
            row.direction === "in" ? money(row.amount) : "",
            row.direction === "out" ? money(row.amount) : "",
          ],
        })),
        totals: [
          [tr("In"), money(sum(rows, (row) => (row.direction === "in" ? row.amount : 0)))],
          [tr("Out"), money(sum(rows, (row) => (row.direction === "out" ? row.amount : 0)))],
        ],
      };
    }
    case "product": {
      const sold = new Map<string, { name: string; code: string; qty: number; amount: number }>();
      for (const sale of await trades("sale")) {
        for (const line of sale.lines) {
          const row = sold.get(line.productId) ?? { name: line.productName, code: line.productCode ?? "", qty: 0, amount: 0 };
          row.qty += line.qty;
          row.amount += line.lineTotal ?? 0;
          sold.set(line.productId, row);
        }
      }
      const rows = [...sold].sort(([, left], [, right]) => right.amount - left.amount);
      return {
        headers: [tr("Name"), tr("Code"), tr("Quantity"), tr("Total")],
        rows: rows.map(([key, row]) => ({ id: key, cells: [row.name, row.code, quantity(row.qty), money(row.amount)] })),
        totals: [[tr("Total"), money(sum(rows, ([, row]) => row.amount))]],
      };
    }
    case "customer":
    case "supplier": {
      const [people, documents] = await Promise.all([getPeople(id), trades(id === "customer" ? "sale" : "purchase")]);
      const byPerson = new Map<string, Trade[]>();
      for (const trade of documents) byPerson.set(trade.partyId ?? "", [...(byPerson.get(trade.partyId ?? "") ?? []), trade]);
      const rows = people.map((person) => {
        const own = byPerson.get(person.id) ?? [];
        return { person, count: own.length, total: sum(own, (trade) => trade.grandTotal), paid: sum(own, (trade) => trade.paidAmount), due: sum(own, (trade) => trade.due) };
      });
      return {
        headers: [tr("Name"), tr("Phone"), id === "customer" ? tr("Sales") : tr("Purchases"), tr("Total"), tr("Paid"), tr("Due")],
        rows: rows.map((row) => ({
          id: row.person.id,
          cells: [row.person.name, row.person.phone ?? "", String(row.count), money(row.total), money(row.paid), money(row.due)],
        })),
        totals: [
          [tr("Total"), money(sum(rows, (row) => row.total))],
          [tr("Due"), money(sum(rows, (row) => row.due))],
        ],
      };
    }
    case "warehouse": {
      const [warehouses, products, sales, purchases] = await Promise.all([getWarehouses(), getProducts(), trades("sale"), trades("purchase")]);
      const rows = warehouses.filter((warehouse) => !warehouseId || warehouse.id === warehouseId);
      return {
        headers: [tr("Warehouse"), tr("On hand"), tr("Sales"), tr("Purchases")],
        rows: rows.map((warehouse) => ({
          id: warehouse.id,
          cells: [
            warehouse.name,
            quantity(sum(products, (product) => product.stocks.find((stock) => stock.warehouseId === warehouse.id)?.qty ?? 0)),
            money(sum(sales.filter((trade) => trade.warehouseId === warehouse.id), (trade) => trade.grandTotal)),
            money(sum(purchases.filter((trade) => trade.warehouseId === warehouse.id), (trade) => trade.grandTotal)),
          ],
        })),
        totals: [],
      };
    }
    case "stock": {
      const products = await getProducts();
      // Only the server has every movement. Without a connection the report still shows what is on hand.
      const summary = await getStockSummary({ from, to, warehouseId: warehouseId || undefined }).catch(() => null);
      if (!summary) {
        return {
          headers: [tr("Name"), tr("Code"), tr("Price"), tr("On hand")],
          rows: products.map((product) => ({ id: product.id, cells: [product.name, product.code, money(product.price), `${quantity(quantityOf(product, warehouseId))} ${product.unit}`] })),
          totals: [],
          note: tr("Connect to the internet to see what came in and went out in this period."),
        };
      }
      const moved = new Map(summary.items.map((item) => [item.productId, item]));
      return {
        headers: [tr("Name"), tr("Code"), tr("Opening"), tr("In"), tr("Out"), tr("Closing"), tr("On hand")],
        rows: products.map((product) => {
          const item = moved.get(product.id);
          const numbers = [item?.opening, item?.received, item?.issued, item?.closing].map((value) => quantity(value ?? 0));
          return { id: product.id, cells: [product.name, product.code, ...numbers, `${quantity(quantityOf(product, warehouseId))} ${product.unit}`] };
        }),
        totals: [],
      };
    }
    case "alerts": {
      const products = (await getProducts()).filter((product) => isLowStock(product, warehouseId));
      return {
        headers: [tr("Name"), tr("Code"), tr("On hand")],
        rows: products.map((product) => ({ id: product.id, cells: [product.name, product.code, `${quantity(quantityOf(product, warehouseId))} ${product.unit}`] })),
        totals: [],
      };
    }
  }
}

function sum<T>(rows: T[], value: (row: T) => number) {
  return Math.round(rows.reduce((total, row) => total + value(row), 0) * 100) / 100;
}

function quantity(value: number) {
  return String(Math.round(value * 100) / 100);
}
