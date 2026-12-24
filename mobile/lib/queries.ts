import { useQuery } from "@tanstack/react-query";
import {
  getAccess,
  getAdjustments,
  getDashboard,
  getEntitlements,
  getExpenseCategories,
  getExpenses,
  getPeople,
  getProduct,
  getProducts,
  getPurchase,
  getPurchases,
  getSale,
  getSales,
  getTransfers,
  getWarehouses,
  type PersonRole,
} from "@/lib/api";
import { currentMonth } from "@/lib/format";

export const queryKeys = {
  access: ["access"] as const,
  entitlements: ["entitlements"] as const,
  warehouses: ["warehouses"] as const,
  products: ["products"] as const,
  product: (id: string) => ["products", id] as const,
  people: (role?: string) => ["people", role ?? "all"] as const,
  sales: ["sales"] as const,
  sale: (id: string) => ["sales", id] as const,
  purchases: ["purchases"] as const,
  purchase: (id: string) => ["purchases", id] as const,
  expenses: ["expenses"] as const,
  expenseCategories: ["expense-categories"] as const,
  adjustments: ["adjustments"] as const,
  transfers: ["transfers"] as const,
  dashboard: (from: string, to: string, warehouseId = "") => ["dashboard", from, to, warehouseId] as const,
};

/** What the stock's package allows. Checked again every few minutes so an expiry or a change shows up. */
export function useEntitlements(enabled = true) {
  return useQuery({ queryKey: queryKeys.entitlements, queryFn: getEntitlements, enabled, staleTime: 60_000, refetchInterval: 5 * 60_000 });
}

/** The signed-in person's role. The server enforces it, and the screens use it to hide the rest. */
export function useAccess(enabled = true) {
  return useQuery({ queryKey: queryKeys.access, queryFn: getAccess, enabled, staleTime: 60_000, refetchInterval: 5 * 60_000 });
}

export function useWarehouses(enabled = true) {
  return useQuery({ queryKey: queryKeys.warehouses, queryFn: getWarehouses, enabled });
}

export function useProducts(enabled = true) {
  return useQuery({ queryKey: queryKeys.products, queryFn: getProducts, enabled });
}

export function useProduct(id: string) {
  return useQuery({ queryKey: queryKeys.product(id), queryFn: () => getProduct(id), enabled: Boolean(id) });
}

export function usePeople(role?: PersonRole, enabled = true) {
  return useQuery({ queryKey: queryKeys.people(role), queryFn: () => getPeople(role), enabled });
}

export function useSales(enabled = true) {
  return useQuery({ queryKey: queryKeys.sales, queryFn: getSales, enabled });
}

export function useSale(id: string) {
  return useQuery({ queryKey: queryKeys.sale(id), queryFn: () => getSale(id), enabled: Boolean(id) });
}

export function usePurchases(enabled = true) {
  return useQuery({ queryKey: queryKeys.purchases, queryFn: getPurchases, enabled });
}

export function usePurchase(id: string) {
  return useQuery({ queryKey: queryKeys.purchase(id), queryFn: () => getPurchase(id), enabled: Boolean(id) });
}

export function useAdjustments(enabled = true) {
  return useQuery({ queryKey: queryKeys.adjustments, queryFn: () => getAdjustments(), enabled });
}

export function useTransfers(enabled = true) {
  return useQuery({ queryKey: queryKeys.transfers, queryFn: () => getTransfers(), enabled });
}

export function useExpenses(enabled = true) {
  return useQuery({ queryKey: queryKeys.expenses, queryFn: () => getExpenses(), enabled });
}

export function useExpenseCategories(enabled = true) {
  return useQuery({ queryKey: queryKeys.expenseCategories, queryFn: getExpenseCategories, enabled });
}

export function useDashboard(query: { from: string; to: string; warehouseId?: string }, enabled = true) {
  return useQuery({
    queryKey: queryKeys.dashboard(query.from, query.to, query.warehouseId ?? ""),
    queryFn: () => getDashboard(query),
    enabled: enabled && Boolean(query.from && query.to && query.from <= query.to),
    placeholderData: (previous) => previous,
  });
}

export { currentMonth };
