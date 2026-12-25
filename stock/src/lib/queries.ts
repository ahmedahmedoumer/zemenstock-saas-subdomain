"use client";

import { queryOptions, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/query-client";
import {
  DEFAULT_PAGE_SIZE,
  getAdjustments,
  getAuditLogs,
  getBanks,
  getCompanySettings,
  getDashboard,
  getExpenseCategories,
  getExpenses,
  getPeople,
  getPermissionGroups,
  getProduct,
  getLowStock,
  getProducts,
  getProductsPage,
  getPurchasePaymentList,
  getPurchases,
  getPurchasesPage,
  getProductionReport,
  getProductions,
  getQuotations,
  getRecipes,
  getReturns,
  getSalePaymentList,
  getSales,
  getSalesPage,
  getStockMovements,
  getStockSummary,
  getTransactions,
  getTransfers,
  getWarehouses,
  type DashboardQuery,
  type PersonRole,
  type RangeParams,
  type ListFilterParams,
  type ProductsListParams,
  type ReturnKind,
  type TradesListParams,
} from "@/lib/api";

/** Reference data changes rarely — keep warm longer. */
const REFERENCE_STALE = 5 * 60_000;
/** Operational lists (trades, expenses). */
const LIST_STALE = 45_000;
/** Dashboard / live summaries. */
const LIVE_STALE = 20_000;

export const queryKeys = {
  warehouses: ["warehouses"] as const,
  companySettings: ["company-settings"] as const,
  storeSettings: ["store-settings"] as const,
  locales: ["locales"] as const,
  localeKeys: ["locales", "keys"] as const,
  localeCatalog: (code: string) => ["locales", "catalog", code] as const,
  products: ["products"] as const,
  lowStock: ["products", "low-stock"] as const,
  productsPage: (params: ProductsListParams) => ["products", "page", params] as const,
  people: (role?: string) => ["people", role ?? "all"] as const,
  banks: ["banks"] as const,
  permissionGroups: ["permission-groups"] as const,
  access: ["access"] as const,
  sales: ["sales"] as const,
  salesPage: (params: TradesListParams) => ["sales", "page", params] as const,
  purchases: ["purchases"] as const,
  purchasesPage: (params: TradesListParams) => ["purchases", "page", params] as const,
  returns: (kind: string) => ["returns", kind] as const,
  expenses: ["expenses"] as const,
  expensesFiltered: (params: ListFilterParams) => ["expenses", params] as const,
  expenseCategories: ["expense-categories"] as const,
  quotations: ["quotations"] as const,
  quotationsFiltered: (params: ListFilterParams) => ["quotations", params] as const,
  adjustments: ["adjustments"] as const,
  adjustmentsFiltered: (params: ListFilterParams) => ["adjustments", params] as const,
  productions: ["productions"] as const,
  productionsFiltered: (params: ListFilterParams) => ["productions", params] as const,
  recipes: ["recipes"] as const,
  productionReport: (params: { from: string; to: string; warehouseId?: string }) => ["productions", "report", params] as const,
  transfers: ["transfers"] as const,
  transfersFiltered: (params: ListFilterParams) => ["transfers", params] as const,
  transactions: ["transactions"] as const,
  salePayments: ["sale-payments"] as const,
  purchasePayments: ["purchase-payments"] as const,
  dashboard: (query: DashboardQuery) => ["dashboard", query] as const,
  attendance: (day: string) => ["hrm", "attendance", day] as const,
  attendanceDays: ["hrm", "attendance", "days"] as const,
  attendanceRecords: ["hrm", "attendance", "records"] as const,
  leave: ["hrm", "leave"] as const,
  leaveTypes: ["hrm", "leave-types"] as const,
  holidays: ["hrm", "holidays"] as const,
  salaries: ["hrm", "salaries"] as const,
  payroll: ["hrm", "payroll"] as const,
  payrollReport: (from: string, to: string) => ["hrm", "payroll", "report", from, to] as const,
  payrollRun: (id: string) => ["hrm", "payroll", id] as const,
  payslips: ["hrm", "payslips"] as const,
};

export function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : error ? fallback : null;
}

export function useInvalidate(...keys: QueryKey[]) {
  const client = useQueryClient();
  return () => Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
}

const reference = {
  warehouses: queryOptions({ queryKey: queryKeys.warehouses, queryFn: getWarehouses, staleTime: REFERENCE_STALE }),
  banks: queryOptions({ queryKey: queryKeys.banks, queryFn: getBanks, staleTime: REFERENCE_STALE }),
  companySettings: queryOptions({ queryKey: queryKeys.companySettings, queryFn: getCompanySettings, staleTime: REFERENCE_STALE }),
};

/** The same lists for forms that read them in one go. What the cache still holds is not asked for again. */
export const cachedWarehouses = () => getQueryClient().fetchQuery(reference.warehouses);
export const cachedBanks = () => getQueryClient().fetchQuery(reference.banks);
export const cachedCompanySettings = () => getQueryClient().fetchQuery(reference.companySettings);

/** After a form adds a warehouse or a person on the side, so the other pages list it too. */
export function forget(...keys: QueryKey[]) {
  for (const queryKey of keys) void getQueryClient().invalidateQueries({ queryKey });
}

export function useWarehouses(enabled = true) {
  return useQuery({ ...reference.warehouses, enabled });
}

export function useCompanySettings() {
  return useQuery(reference.companySettings);
}

/** What the bell counts: a short list, not every product. Read again while the page stays open, as others sell too. */
export function useLowStock(enabled = true) {
  return useQuery({ queryKey: queryKeys.lowStock, queryFn: getLowStock, enabled, staleTime: LIST_STALE, refetchInterval: 60_000, refetchOnWindowFocus: true });
}

export function useProducts(enabled = true) {
  return useQuery({ queryKey: queryKeys.products, queryFn: getProducts, enabled, staleTime: LIST_STALE });
}

export function useProduct(id: string) {
  return useQuery({ queryKey: [...queryKeys.products, id], queryFn: () => getProduct(id), enabled: Boolean(id), staleTime: LIST_STALE });
}

export function useProductsPage(params: ProductsListParams) {
  const query = {
    page: params.page ?? 1,
    limit: params.limit ?? DEFAULT_PAGE_SIZE,
    search: params.search,
    warehouseId: params.warehouseId,
    code: params.code,
    product: params.product,
    productId: params.productId,
    category: params.category,
    brand: params.brand,
  };
  return useQuery({
    queryKey: queryKeys.productsPage(query),
    queryFn: () => getProductsPage(query),
    staleTime: LIST_STALE,
    placeholderData: (previous) => previous,
  });
}

export function usePeople(role?: PersonRole, enabled = true) {
  return useQuery({ queryKey: queryKeys.people(role), queryFn: () => getPeople(role), enabled, staleTime: REFERENCE_STALE });
}

export function usePermissionGroups(enabled = true) {
  return useQuery({ enabled, queryKey: queryKeys.permissionGroups, queryFn: getPermissionGroups, staleTime: LIST_STALE });
}

export function useBanks(enabled = true) {
  return useQuery({ ...reference.banks, enabled });
}

export function useSales(enabled = true, params: RangeParams = {}) {
  return useQuery({ queryKey: [...queryKeys.sales, params], queryFn: () => getSales(params), enabled, staleTime: LIST_STALE });
}

export function useSalesPage(params: TradesListParams, enabled = true) {
  const query = {
    page: params.page ?? 1,
    limit: params.limit ?? DEFAULT_PAGE_SIZE,
    search: params.search,
    reference: params.reference,
    party: params.party,
    partyId: params.partyId,
    warehouse: params.warehouse,
    warehouseId: params.warehouseId,
    status: params.status,
    fulfillmentStatus: params.fulfillmentStatus,
  };
  return useQuery({
    queryKey: queryKeys.salesPage(query),
    queryFn: () => getSalesPage(query),
    enabled,
    staleTime: LIST_STALE,
    placeholderData: (previous) => previous,
  });
}

export function usePurchases(enabled = true, params: RangeParams = {}) {
  return useQuery({ queryKey: [...queryKeys.purchases, params], queryFn: () => getPurchases(params), enabled, staleTime: LIST_STALE });
}

export function usePurchasesPage(params: TradesListParams, enabled = true) {
  const query = {
    page: params.page ?? 1,
    limit: params.limit ?? DEFAULT_PAGE_SIZE,
    search: params.search,
    reference: params.reference,
    party: params.party,
    partyId: params.partyId,
    warehouse: params.warehouse,
    warehouseId: params.warehouseId,
    status: params.status,
    fulfillmentStatus: params.fulfillmentStatus,
  };
  return useQuery({
    queryKey: queryKeys.purchasesPage(query),
    queryFn: () => getPurchasesPage(query),
    enabled,
    staleTime: LIST_STALE,
    placeholderData: (previous) => previous,
  });
}

export function useReturns(kind: ReturnKind, enabled = true, params: RangeParams = {}) {
  return useQuery({ queryKey: [...queryKeys.returns(kind), params], queryFn: () => getReturns(kind, params), enabled, staleTime: LIST_STALE });
}

export function useExpenses(params: ListFilterParams = {}, enabled = true) {
  return useQuery({
    enabled,
    queryKey: queryKeys.expensesFiltered(params),
    queryFn: () => getExpenses(params),
    staleTime: LIST_STALE,
    placeholderData: (previous) => previous,
  });
}

export function useExpenseCategories() {
  return useQuery({ queryKey: queryKeys.expenseCategories, queryFn: getExpenseCategories, staleTime: REFERENCE_STALE });
}

export function useQuotations(params: ListFilterParams = {}, enabled = true) {
  return useQuery({
    enabled,
    queryKey: queryKeys.quotationsFiltered(params),
    queryFn: () => getQuotations(params),
    staleTime: LIST_STALE,
    placeholderData: (previous) => previous,
  });
}

export function useAdjustments(params: ListFilterParams = {}, enabled = true) {
  return useQuery({
    enabled,
    queryKey: queryKeys.adjustmentsFiltered(params),
    queryFn: () => getAdjustments(params),
    staleTime: LIST_STALE,
    placeholderData: (previous) => previous,
  });
}

export function useProductions(enabled = true, params: ListFilterParams = {}) {
  return useQuery({
    queryKey: queryKeys.productionsFiltered(params),
    queryFn: () => getProductions(params),
    enabled,
    staleTime: LIST_STALE,
    placeholderData: (previous) => previous,
  });
}

export function useRecipes(enabled = true) {
  return useQuery({ queryKey: queryKeys.recipes, queryFn: getRecipes, enabled, staleTime: LIST_STALE });
}

export function useProductionReport(params: { from: string; to: string; warehouseId?: string }, enabled = true) {
  return useQuery({
    queryKey: queryKeys.productionReport(params),
    queryFn: () => getProductionReport(params),
    enabled,
    staleTime: LIST_STALE,
  });
}

export function useTransfers(enabled = true, params: ListFilterParams = {}) {
  return useQuery({
    queryKey: queryKeys.transfersFiltered(params),
    queryFn: () => getTransfers(params),
    enabled,
    staleTime: LIST_STALE,
    placeholderData: (previous) => previous,
  });
}

export function useTransactions(enabled = true, params: RangeParams = {}) {
  return useQuery({ queryKey: [...queryKeys.transactions, params], queryFn: () => getTransactions(params), enabled, staleTime: LIST_STALE });
}

export function useStockMovements(enabled: boolean, params: RangeParams & { productId?: string }) {
  return useQuery({ queryKey: ["stock-movements", params], queryFn: () => getStockMovements(params), enabled, staleTime: LIVE_STALE });
}

export function useStockSummary(enabled: boolean, params: RangeParams) {
  return useQuery({
    queryKey: ["stock-movements", "summary", params],
    queryFn: () => getStockSummary(params),
    enabled,
    staleTime: LIVE_STALE,
    placeholderData: (previous) => previous,
  });
}

export function useAuditLogs(enabled: boolean, params: { page: number; limit: number }) {
  return useQuery({
    queryKey: ["audit-logs", params],
    queryFn: () => getAuditLogs(params),
    enabled,
    staleTime: LIVE_STALE,
    placeholderData: (previous) => previous,
  });
}

export function useSalePayments(enabled = true) {
  return useQuery({ queryKey: queryKeys.salePayments, queryFn: getSalePaymentList, enabled, staleTime: LIST_STALE });
}

export function usePurchasePayments(enabled = true) {
  return useQuery({ queryKey: queryKeys.purchasePayments, queryFn: getPurchasePaymentList, enabled, staleTime: LIST_STALE });
}

export function useDashboard(query: DashboardQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.dashboard(query),
    queryFn: () => getDashboard(query),
    enabled,
    staleTime: LIVE_STALE,
  });
}
