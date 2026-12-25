import type { PermissionGroup, PermissionMap } from "@/lib/preferences";
import { pushAlert } from "@/lib/alerts";
import {
  backendUrl,
  packageExpiredEvent,
  readError,
  request,
  sameStock,
  withTenant,
} from "@/lib/http";

export { packageExpiredEvent };

export type Warehouse = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  country: string | null;
  city: string | null;
  zipCode: string | null;
};

export type Product = {
  id: string;
  name: string;
  genericName: string | null;
  code: string;
  cost: number;
  price: number;
  unit: string;
  purchaseUnit: string;
  salesUnit: string;
  discount: number;
  orderTax: number;
  taxType: "inclusive" | "exclusive";
  initialQty: number;
  warehouseId: string;
  warehouseName: string;
  category: string | null;
  brand: string | null;
  model: string | null;
  barcodeSymbology: string | null;
  featured: boolean;
  hasCommission: boolean;
  commissionType: "percent" | "fixed" | null;
  commissionValue: number | null;
  note: string | null;
  stockAlert: number | null;
  imageUrl: string | null;
  imageUrls?: string[];
  stocks: { warehouseId: string; warehouseName: string; qty: number; tracked: boolean; stockAlert?: number | null }[];
  totalQty: number;
  createdAt: string;
  updatedAt: string;
};

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export function imageSrc(imageUrl: string | null) {
  if (!imageUrl) return null;
  if (imageUrl.startsWith("http")) return imageUrl;
  return `${API_URL}${imageUrl}`;
}

export function productImages(product: { imageUrl: string | null; imageUrls?: string[] | null }) {
  const stored = product.imageUrls?.filter((url) => url.trim()) ?? [];
  if (stored.length) return stored.slice(0, 3);
  return product.imageUrl ? [product.imageUrl] : [];
}

export function money(value: number) {
  const formatted = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `$ -${formatted}` : `$ ${formatted}`;
}

export type Entitlements = {
  /** False when the stock has no package, which leaves everything open. */
  restricted: boolean;
  packageName: string | null;
  status: string | null;
  expiresAt: string | null;
  expired: boolean;
  modules: string[];
  maxProducts: number | null;
  maxWarehouses: number | null;
};

/** What the stock's package allows. Fails quietly so the page can decide what to show. */
export async function getEntitlements(): Promise<Entitlements> {
  const headers = new Headers();
  await withTenant(headers);
  const response = await fetch(backendUrl("/entitlements"), { cache: "no-store", credentials: "include", headers });
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as Entitlements;
}

export type StaffAccess = {
  owner: boolean;
  /** The id this person's records are signed with. */
  actorId: string | null;
  permissions: PermissionMap;
  allWarehouses: boolean;
  warehouseIds: string[];
};

/** What the signed-in person may do. The API enforces it, and the pages use it to hide the rest. */
export async function getMyAccess(): Promise<StaffAccess> {
  const headers = new Headers();
  await withTenant(headers);
  const response = await fetch(backendUrl("/access/me"), { cache: "no-store", credentials: "include", headers });
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as StaffAccess;
}

type RoleBody = { name: string; description: string; permissions: PermissionMap };

export function getPermissionGroups() {
  return request<PermissionGroup[]>("/permission-groups", { noStore: true });
}

export function createPermissionGroup(body: RoleBody & { id?: string }) {
  return request<PermissionGroup>("/permission-groups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function updatePermissionGroup(id: string, body: RoleBody) {
  return request<PermissionGroup>(`/permission-groups/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deletePermissionGroup(id: string) {
  return request<{ deleted: boolean }>(`/permission-groups/${id}`, { method: "DELETE" });
}

export function getWarehouses() {
  return request<Warehouse[]>("/warehouses");
}

export type PageResult<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
};

export const DEFAULT_PAGE_SIZE = 10;

function withQuery(path: string, params?: object) {
  if (!params) return path;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") continue;
    query.set(key, String(value));
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

export type ProductsListParams = {
  page?: number;
  limit?: number;
  search?: string;
  warehouseId?: string;
  code?: string;
  product?: string;
  productId?: string;
  category?: string;
  brand?: string;
};

export type LowStock = {
  id: string;
  name: string;
  /** Null when the alert is on the product as a whole. */
  warehouseId: string | null;
  warehouseName: string | null;
  qty: number;
  alert: number;
  updatedAt: string;
};

export function getLowStock() {
  return request<LowStock[]>("/products/low-stock", { noStore: true });
}

export function getProducts() {
  return request<Product[]>("/products");
}

export function getProductsPage(params: ProductsListParams) {
  return request<PageResult<Product>>(
    withQuery("/products", {
      page: params.page ?? 1,
      limit: params.limit ?? DEFAULT_PAGE_SIZE,
      search: params.search,
      warehouseId: params.warehouseId,
      code: params.code,
      product: params.product,
      productId: params.productId,
      category: params.category,
      brand: params.brand,
    }),
  );
}

export function getProduct(id: string) {
  return request<Product>(`/products/${id}`);
}

export function createProduct(body: FormData) {
  return request<Product>("/products", { method: "POST", body });
}

export function updateProduct(id: string, body: FormData) {
  return request<Product>(`/products/${id}`, { method: "PATCH", body });
}

export function deleteProduct(id: string) {
  return request<{ deleted: boolean }>(`/products/${id}`, {
    method: "DELETE",
  });
}

export async function downloadProducts() {
  const headers = new Headers();
  const slug = await withTenant(headers);
  let response: Response;
  try {
    response = await fetch(backendUrl("/products/export"), { cache: "no-store", credentials: "include", headers });
  } catch {
    throw new Error("Cannot reach the API. Start the backend on port 3001.");
  }
  sameStock(response, slug);
  if (!response.ok) throw new Error(await readError(response));
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "products.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export type ImportResult = { created: number; errors: string[] };

export function importProducts(file: File) {
  const body = new FormData();
  body.set("file", file);
  return request<ImportResult>("/products/import", {
    method: "POST",
    body,
  });
}

export function importSales(file: File) {
  const body = new FormData();
  body.set("file", file);
  return request<ImportResult>("/sales/import", { method: "POST", body });
}

export function importPurchases(file: File) {
  const body = new FormData();
  body.set("file", file);
  return request<ImportResult>("/purchases/import", { method: "POST", body });
}

export function importPeople(role: "supplier" | "customer", file: File) {
  const body = new FormData();
  body.set("file", file);
  return request<ImportResult>(`/people/import?role=${role}`, { method: "POST", body });
}

export type PersonRole = "supplier" | "customer" | "user";

export type Person = {
  id: string;
  role: PersonRole;
  name: string;
  phone: string | null;
  email: string | null;
  telegramUsername: string | null;
  warehouseId: string | null;
  warehouseIds: string[];
  allWarehouses: boolean;
  warehouseName: string | null;
  due: number;
  returnDue: number;
  permissionGroupId: string | null;
  owner?: boolean;
  /** False while the person's account is switched off. */
  active?: boolean;
};

export type Bank = {
  id: string;
  name: string;
  accountNumber: string | null;
  kind?: "bank" | "cash";
  openingBalance: number;
  balance: number;
};

export type StockUnitRecord = { id: string; name: string; shortName: string };

export type PaymentStatus = "pending" | "partial" | "paid";
export type PaymentMethod = "bank" | "cash";

export type TradeLine = {
  key: string;
  productId: string;
  productName: string;
  productCode: string;
  qty: number;
  unit: string;
  unitPrice: number;
  discount: number;
  tax: number;
  taxType: "inclusive" | "exclusive";
  lineTotal: number;
};

export type Trade = {
  id: string;
  reference: string;
  partyId: string;
  partyName: string;
  warehouseId: string;
  warehouseName: string;
  lines: TradeLine[];
  discount: number;
  subtotal: number;
  grandTotal: number;
  paidAmount: number;
  due: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  bankId: string | null;
  bankName: string | null;
  fulfillmentStatus: "pending" | "ordered" | "completed" | "delivered" | "received";
  notes: string | null;
  date: string;
  createdAt: string;
  createdById: string | null;
  returned?: boolean;
};

export type LedgerTransaction = {
  id: string;
  source: "purchase" | "sale" | "expense" | "sale-return" | "purchase-return";
  sourceId: string;
  reference: string;
  partyName: string;
  method: PaymentMethod;
  bankId: string | null;
  bankName: string | null;
  accountNumber?: string | null;
  accountKind?: "bank" | "cash" | null;
  payslipUrl: string | null;
  direction: "in" | "out";
  amount: number;
  warehouseId: string | null;
  createdById: string | null;
  createdAt: string;
};

export function getPeople(role?: PersonRole) {
  return request<Person[]>(role ? `/people?role=${role}` : "/people");
}

export function createPerson(body: {
  role: PersonRole;
  name: string;
  phone: string | null;
  email: string | null;
  telegramUsername?: string | null;
  password?: string | null;
  warehouseId?: string | null;
  warehouseIds?: string[];
  allWarehouses?: boolean;
  permissionGroupId?: string | null;
}) {
  return request<Person>("/people", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updatePerson(
  id: string,
  body: {
    name?: string;
    phone?: string | null;
    email?: string | null;
    telegramUsername?: string | null;
    password?: string | null;
    warehouseId?: string | null;
    warehouseIds?: string[];
    allWarehouses?: boolean;
    permissionGroupId?: string | null;
  },
) {
  return request<Person>(`/people/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deletePerson(id: string) {
  return request<{ deleted: boolean }>(`/people/${id}`, { method: "DELETE" });
}

export function getBanks() {
  return request<Bank[]>("/banks");
}

export function createBank(body: { name: string; accountNumber: string; openingBalance?: number }) {
  return request<Bank>("/banks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteBank(id: string) {
  return request<{ deleted: boolean }>(`/banks/${id}`, { method: "DELETE" });
}

export function getUnits() {
  return request<StockUnitRecord[]>("/units");
}

export function createUnit(body: { name: string; shortName: string }) {
  return request<StockUnitRecord>("/units", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteUnit(id: string) {
  return request<{ deleted: boolean }>(`/units/${id}`, { method: "DELETE" });
}

export function uploadPayslip(file: File) {
  const form = new FormData();
  form.set("file", file);
  return request<{ url: string }>("/transactions/payslip", { method: "POST", body: form });
}

export async function withPayslip<T extends Record<string, unknown>>(method: PaymentMethod, file: File | null, body: T) {
  if (method !== "bank" || !file) return body;
  const uploaded = await uploadPayslip(file);
  return { ...body, payslipUrl: uploaded.url };
}

export type RangeParams = { from?: string; to?: string; warehouseId?: string };

export function getTransactions(params?: RangeParams & { bankId?: string }) {
  return request<LedgerTransaction[]>(withQuery("/transactions", params));
}

export type StockMovement = {
  id: string;
  productId: string;
  productName: string;
  productCode: string;
  unit: string;
  warehouseId: string;
  warehouseName: string;
  change: number;
  balance: number;
  kind: string;
  undo: boolean;
  sourceId: string | null;
  reference: string | null;
  createdByName: string | null;
  createdAt: string;
};

export type StockSummary = {
  recordedSince: string | null;
  items: { productId: string; opening: number; received: number; issued: number; closing: number }[];
};

export function getStockMovements(params: RangeParams & { productId?: string }) {
  return request<StockMovement[]>(withQuery("/stock-movements", params), { noStore: true });
}

export function getStockSummary(params: RangeParams) {
  return request<StockSummary>(withQuery("/stock-movements/summary", params), { noStore: true });
}

export type AuditLog = {
  id: string;
  actorName: string | null;
  action: string;
  entityId: string;
  entityName: string | null;
  createdAt: string;
};

export function getAuditLogs(params: { page?: number; limit?: number; entityId?: string } = {}) {
  return request<PageResult<AuditLog>>(withQuery("/audit-logs", params), { noStore: true });
}

export function setPersonActive(id: string, active: boolean) {
  return request<Person>(`/people/${id}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active }),
  });
}

export type TradesListParams = {
  page?: number;
  limit?: number;
  search?: string;
  reference?: string;
  party?: string;
  partyId?: string;
  warehouse?: string;
  warehouseId?: string;
  status?: string;
  fulfillmentStatus?: string;
};

export type ListFilterParams = {
  warehouseId?: string;
  partyId?: string;
  categoryId?: string;
  from?: string;
  to?: string;
  status?: string;
  paymentMethod?: string;
  bankId?: string;
};

export function getPurchases(params?: RangeParams) {
  return request<Trade[]>(withQuery("/purchases", params));
}

export function getPurchasesPage(params: TradesListParams) {
  return request<PageResult<Trade>>(
    withQuery("/purchases", {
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
    }),
  );
}

export function getPurchase(id: string) {
  return request<Trade>(`/purchases/${id}`);
}

export function nextPurchaseReference() {
  return request<{ reference: string }>("/purchases/next-reference");
}

export function createPurchase(body: Record<string, unknown>) {
  return request<Trade>("/purchases", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deletePurchase(id: string) {
  return request<{ deleted: boolean }>(`/purchases/${id}`, { method: "DELETE" });
}

export function getSales(params?: RangeParams) {
  return request<Trade[]>(withQuery("/sales", params));
}

export function getSalesPage(params: TradesListParams) {
  return request<PageResult<Trade>>(
    withQuery("/sales", {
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
    }),
  );
}

export function getSale(id: string) {
  return request<Trade>(`/sales/${id}`);
}

export function nextSaleReference() {
  return request<{ reference: string }>("/sales/next-reference");
}

export function createSale(body: Record<string, unknown>) {
  return request<Trade>("/sales", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteSale(id: string) {
  return request<{ deleted: boolean }>(`/sales/${id}`, { method: "DELETE" });
}

export type WarehouseInput = {
  name: string;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
  zipCode?: string | null;
};

export function createWarehouse(body: WarehouseInput) {
  return request<Warehouse>("/warehouses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateWarehouse(id: string, body: WarehouseInput) {
  return request<Warehouse>(`/warehouses/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteWarehouse(id: string) {
  return request<{ deleted: boolean }>(`/warehouses/${id}`, { method: "DELETE" });
}

export function updatePurchase(id: string, body: Record<string, unknown>) {
  return request<Trade>(`/purchases/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateSale(id: string, body: Record<string, unknown>) {
  return request<Trade>(`/sales/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function getPurchasePayments(id: string) {
  return request<LedgerTransaction[]>(`/purchases/${id}/payments`);
}

export function getSalePayments(id: string) {
  return request<LedgerTransaction[]>(`/sales/${id}/payments`);
}

export function addPurchasePayment(id: string, body: Record<string, unknown>) {
  return request<Trade>(`/purchases/${id}/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function addSalePayment(id: string, body: Record<string, unknown>) {
  return request<Trade>(`/sales/${id}/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export type Installment = LedgerTransaction & {
  partyId: string | null;
  documentStatus: PaymentStatus | null;
  documentGrandTotal: number | null;
  documentPaid: number | null;
  documentDue: number | null;
};

export type TransferLine = {
  productId: string;
  productName: string;
  productCode: string;
  qty: number;
  unitCost: number;
  discount: number;
  tax: number;
};

export type StockTransfer = {
  id: string;
  reference: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  fromWarehouseName: string;
  toWarehouseName: string;
  receiverId: string | null;
  receiverName: string | null;
  lines: TransferLine[];
  status: "pending" | "approved" | "rejected";
  approvedBy: string | null;
  approverName: string | null;
  createdAt: string;
  decidedAt: string | null;
  createdById: string | null;
  notes: string | null;
  discount: number;
  orderTax: number;
  shipping: number;
};

export function getPurchasePaymentList() {
  return request<Installment[]>("/purchase-payments");
}

export function getSalePaymentList() {
  return request<Installment[]>("/sales-payments");
}

export type ReturnKind = "sale" | "purchase";

export type ReturnLine = TradeLine;

export type StockReturn = {
  id: string;
  kind: ReturnKind;
  reference: string;
  sourceId: string;
  sourceReference: string;
  partyId: string;
  partyName: string;
  warehouseId: string;
  warehouseName: string;
  lines: ReturnLine[];
  discount: number;
  subtotal: number;
  grandTotal: number;
  paidAmount: number;
  due: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  bankId: string | null;
  bankName: string | null;
  createdAt: string;
  createdById: string | null;
  notes: string | null;
};

export type ReturnSourceLine = {
  productId: string;
  productName: string;
  productCode: string;
  soldQty: number;
  returnedQty: number;
  availableQty: number;
  unitPrice: number;
};

export type ReturnSource = {
  id: string;
  reference: string;
  partyId: string;
  partyName: string;
  warehouseId: string;
  warehouseName: string;
  createdAt: string;
  lines: ReturnSourceLine[];
};

function returnBase(kind: ReturnKind) {
  return kind === "sale" ? "/sale-returns" : "/purchase-returns";
}

export function getReturns(kind: ReturnKind, params?: RangeParams) {
  return request<StockReturn[]>(withQuery(returnBase(kind), params));
}

export function getReturn(kind: ReturnKind, id: string) {
  return request<StockReturn>(`${returnBase(kind)}/${id}`);
}

export function getReturnSource(kind: ReturnKind, sourceId: string) {
  return request<ReturnSource>(`${returnBase(kind)}/source/${sourceId}`);
}

export function createReturn(kind: ReturnKind, body: { sourceId: string; notes?: string | null; lines: { productId: string; qty: number }[] }) {
  return request<StockReturn>(returnBase(kind), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateReturn(kind: ReturnKind, id: string, body: { notes?: string | null; lines: { productId: string; qty: number }[] }) {
  return request<StockReturn>(`${returnBase(kind)}/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteReturn(kind: ReturnKind, id: string) {
  return request<{ deleted: boolean }>(`${returnBase(kind)}/${id}`, { method: "DELETE" });
}

export function getReturnPayments(kind: ReturnKind, id: string) {
  return request<LedgerTransaction[]>(`${returnBase(kind)}/${id}/payments`);
}

export function addReturnPayment(kind: ReturnKind, id: string, body: Record<string, unknown>) {
  return request<StockReturn>(`${returnBase(kind)}/${id}/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function payDue(id: string, body: { amount: number; paymentMethod: PaymentMethod; bankId?: string | null; payslipUrl?: string | null }) {
  return request<{ paid: number; remaining: number; documents: number; person: Person }>(`/people/${id}/pay-due`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function payReturnDue(id: string, body: { amount: number; paymentMethod: PaymentMethod; bankId?: string | null; payslipUrl?: string | null }) {
  return request<{ paid: number; remaining: number; documents: number; person: Person }>(`/people/${id}/pay-return-due`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function getTransfers(params?: ListFilterParams) {
  return request<StockTransfer[]>(withQuery("/transfers", params));
}

export function nextTransferReference() {
  return request<{ reference: string }>("/transfers/next-reference");
}

export function createTransfer(body: {
  fromWarehouseId: string;
  toWarehouseId: string;
  receiverId: string;
  notes?: string | null;
  date?: string | null;
  discount?: number;
  orderTax?: number;
  shipping?: number;
  lines: { productId: string; qty: number; unitCost?: number; discount?: number; tax?: number }[];
}) {
  return request<StockTransfer>("/transfers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export type ExpenseCategory = {
  id: string;
  name: string;
};

export type ExpenseSchedule = "fixed" | "range";

export type Expense = {
  id: string;
  reference: string;
  categoryId: string;
  categoryName: string;
  warehouseId: string;
  warehouseName: string;
  amount: number;
  paymentMethod: PaymentMethod;
  bankId: string | null;
  bankName: string | null;
  details: string | null;
  schedule: ExpenseSchedule;
  date: string | null;
  startDate: string | null;
  endDate: string | null;
  dayCount: number;
  dailyAmount: number;
  createdAt: string;
  createdById: string | null;
};

export type DashboardPoint = {
  date: string;
  sales: number;
  purchases: number;
  sent: number;
  received: number;
};

export type DashboardReport = {
  from: string;
  to: string;
  sales: number;
  purchases: number;
  salesReturn: number;
  purchasesReturn: number;
  expenses: number;
  profit: number;
  series: DashboardPoint[];
  topProducts: { id: string; name: string; qty: number; amount: number }[];
  topCustomers: { id: string; name: string; amount: number }[];
  recentSales: {
    id: string;
    reference: string;
    customer: string;
    warehouse: string;
    total: number;
    paid: number;
    due: number;
    paymentStatus: PaymentStatus;
  }[];
};

export function getExpenseCategories() {
  return request<ExpenseCategory[]>("/expense-categories");
}

export function createExpenseCategory(name: string) {
  return request<ExpenseCategory>("/expense-categories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export function deleteExpenseCategory(id: string) {
  return request<{ deleted: boolean }>(`/expense-categories/${id}`, { method: "DELETE" });
}

export function getExpenses(params?: ListFilterParams) {
  return request<Expense[]>(withQuery("/expenses", params));
}

export function createExpense(body: {
  categoryId: string;
  warehouseId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  bankId?: string | null;
  payslipUrl?: string | null;
  details?: string | null;
  schedule: ExpenseSchedule;
  date?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}) {
  return request<Expense>("/expenses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteExpense(id: string) {
  return request<{ deleted: boolean }>(`/expenses/${id}`, { method: "DELETE" });
}

export type DashboardQuery = {
  from: string;
  to: string;
  warehouseId?: string;
  actorId?: string;
  warehouseIds?: string;
  includeProfit?: boolean;
};

export function getDashboard(query: DashboardQuery) {
  const params = new URLSearchParams({ from: query.from, to: query.to });
  if (query.warehouseId) params.set("warehouseId", query.warehouseId);
  if (query.actorId) params.set("actorId", query.actorId);
  if (query.warehouseIds) params.set("warehouseIds", query.warehouseIds);
  params.set("includeProfit", query.includeProfit === false ? "0" : "1");
  return request<DashboardReport>(`/dashboard?${params.toString()}`);
}

export function decideTransfer(id: string, status: "approved" | "rejected", userId: string) {
  return request<StockTransfer>(`/transfers/${id}/${status === "approved" ? "approve" : "reject"}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });
}

export type AdjustmentLine = {
  productId: string;
  productName: string;
  productCode: string;
  systemQty: number;
  actualQty: number;
  difference: number;
  action: "add" | "reduce" | "same";
};

export type StockAdjustment = {
  id: string;
  reference: string;
  warehouseId: string;
  warehouseName: string;
  notes: string | null;
  added: number;
  reduced: number;
  createdAt: string;
  createdById: string | null;
  lines: AdjustmentLine[];
};

export function getAdjustments(params?: ListFilterParams) {
  return request<StockAdjustment[]>(withQuery("/adjustments", params));
}

export function getAdjustment(id: string) {
  return request<StockAdjustment>(`/adjustments/${id}`);
}

export function nextAdjustmentReference() {
  return request<{ reference: string }>("/adjustments/next-reference");
}

export function createAdjustment(body: {
  warehouseId: string;
  notes?: string | null;
  date?: string | null;
  lines: { productId: string; actualQty: number }[];
}) {
  return request<StockAdjustment>("/adjustments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateAdjustment(
  id: string,
  body: {
    warehouseId: string;
    notes?: string | null;
    date?: string | null;
    lines: { productId: string; actualQty: number }[];
  },
) {
  return request<StockAdjustment>(`/adjustments/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteAdjustment(id: string) {
  return request<{ deleted: boolean }>(`/adjustments/${id}`, { method: "DELETE" });
}

export type RecipeLine = {
  productId: string;
  productName: string;
  productCode: string;
  unit: string;
  qty: number;
  wastePercent: number;
  unitCost: number;
};

export type RecipeFormula = {
  id: string;
  name: string;
  productId: string;
  productName: string;
  productCode: string;
  unit: string;
  yieldQty: number;
  price: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  createdById: string | null;
  lines: RecipeLine[];
};

export type ProductionLine = {
  productId: string;
  productName: string;
  productCode: string;
  unit: string;
  baseQty: number;
  wastePercent: number;
  wasteQty: number;
  deductQty: number;
  unitCost: number;
  lineCost: number;
};

export type ProductionRun = {
  id: string;
  reference: string;
  recipeId: string;
  recipeName: string;
  warehouseId: string;
  warehouseName: string;
  productId: string;
  productName: string;
  productCode: string;
  batches: number;
  yieldQty: number;
  plannedQty: number;
  outputWasteQty: number;
  goodQty: number;
  ingredientWasteQty: number;
  totalCost: number;
  unitCost: number;
  unitPrice: number;
  totalPrice: number;
  wasteCost: number;
  margin: number;
  notes: string | null;
  date: string;
  createdAt: string;
  createdById: string | null;
  lines: ProductionLine[];
};

export type ProductionReport = {
  rows: ProductionRun[];
  totals: {
    goodQty: number;
    outputWasteQty: number;
    ingredientWasteQty: number;
    totalCost: number;
    totalPrice: number;
    wasteCost: number;
    margin: number;
  };
};

export function getRecipes() {
  return request<RecipeFormula[]>("/recipes");
}

export function getRecipe(id: string) {
  return request<RecipeFormula>(`/recipes/${id}`);
}

export function createRecipe(body: {
  name: string;
  productId: string;
  yieldQty: number;
  notes?: string | null;
  lines: { productId: string; qty: number; wastePercent: number }[];
}) {
  return request<RecipeFormula>("/recipes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateRecipe(
  id: string,
  body: {
    name: string;
    productId: string;
    yieldQty: number;
    notes?: string | null;
    lines: { productId: string; qty: number; wastePercent: number }[];
  },
) {
  return request<RecipeFormula>(`/recipes/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteRecipe(id: string) {
  return request<{ deleted: boolean }>(`/recipes/${id}`, { method: "DELETE" });
}

export function getProductions(params?: ListFilterParams) {
  return request<ProductionRun[]>(withQuery("/production", params));
}

export function getProduction(id: string) {
  return request<ProductionRun>(`/production/${id}`);
}

export function nextProductionReference() {
  return request<{ reference: string }>("/production/next-reference");
}

export function getProductionReport(params: { from?: string; to?: string; warehouseId?: string }) {
  return request<ProductionReport>(withQuery("/production/report", params));
}

export function createProduction(body: {
  recipeId: string;
  warehouseId: string;
  batches: number;
  outputWasteQty: number;
  notes?: string | null;
  date?: string | null;
}) {
  return request<ProductionRun>("/production", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateProduction(
  id: string,
  body: {
    recipeId: string;
    warehouseId: string;
    batches: number;
    outputWasteQty: number;
    notes?: string | null;
    date?: string | null;
  },
) {
  return request<ProductionRun>(`/production/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteProduction(id: string) {
  return request<{ deleted: boolean }>(`/production/${id}`, { method: "DELETE" });
}

export type QuotationStatus = "draft" | "sent" | "accepted" | "cancelled";

export type QuotationLine = {
  key: string;
  productId: string;
  productName: string;
  productCode: string;
  qty: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
};

export type Quotation = {
  id: string;
  reference: string;
  partyId: string;
  partyName: string;
  warehouseId: string;
  warehouseName: string;
  discount: number;
  notes: string | null;
  validUntil: string | null;
  status: QuotationStatus;
  lines: QuotationLine[];
  subtotal: number;
  grandTotal: number;
  createdAt: string;
  createdById: string | null;
};

export function getQuotations(params?: ListFilterParams) {
  return request<Quotation[]>(withQuery("/quotations", params));
}

export function getQuotation(id: string) {
  return request<Quotation>(`/quotations/${id}`);
}

export function nextQuotationReference() {
  return request<{ reference: string }>("/quotations/next-reference");
}

export function createQuotation(body: {
  partyId: string;
  warehouseId: string;
  discount: number;
  notes?: string | null;
  validUntil?: string | null;
  lines: { productId: string; qty: number; unitPrice: number; discount?: number }[];
}) {
  return request<Quotation>("/quotations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateQuotation(
  id: string,
  body: {
    partyId: string;
    warehouseId: string;
    discount: number;
    notes?: string | null;
    validUntil?: string | null;
    lines: { productId: string; qty: number; unitPrice: number; discount?: number }[];
  },
) {
  return request<Quotation>(`/quotations/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateQuotationStatus(id: string, status: QuotationStatus) {
  return request<Quotation>(`/quotations/${id}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
}

export function deleteQuotation(id: string) {
  return request<{ deleted: boolean }>(`/quotations/${id}`, { method: "DELETE" });
}

export type StoreCategory = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  published: boolean;
  parentId: string | null;
};

export type StoreBrand = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  published: boolean;
};

export type StoreCollectionProduct = {
  productId: string;
  sortOrder: number;
};

export type StoreCollection = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  displayLimit: number;
  published: boolean;
  productIds: string[];
  products: StoreCollectionProduct[];
};

export type StoreCollectionInput = {
  name: string;
  slug?: string;
  description?: string | null;
  sortOrder?: number;
  displayLimit?: number;
  published?: boolean;
  products?: StoreCollectionProduct[];
};

export type StoreDiscount = {
  id: string;
  code: string;
  name: string;
  type: "percent" | "fixed";
  value: number;
  active: boolean;
};

export type StoreOrderLine = {
  productId: string;
  name: string;
  code: string;
  slug: string | null;
  imageUrl: string | null;
  qty: number;
  unitPrice: number;
  lineTotal: number;
};

export type StoreOrderAddress = {
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  country: string;
  postalCode: string | null;
};

export type StoreOrderRow = {
  id: string;
  reference: string;
  saleId: string;
  warehouseId: string;
  warehouseName: string;
  status: "placed" | "confirmed" | "shipped" | "delivered" | "cancelled";
  paymentStatus: "pending" | "paid" | string;
  paymentMethod?: "cash" | "bank" | null;
  customer: { id: string; name: string; email: string };
  shippingAddress: StoreOrderAddress;
  shipping: { id: string | null; name: string; amount: number };
  discountCode: string | null;
  lines: StoreOrderLine[];
  totals: {
    subtotal: number;
    discount: number;
    merchandise: number;
    tax: number;
    shipping: number;
    payable: number;
    currency?: string;
    currencySymbol?: string;
  };
  notes: string | null;
  createdAt: string;
};

const json = { "Content-Type": "application/json" };

export function getStoreCategories() {
  return request<{ categories: StoreCategory[]; virtual: string[] }>("/product-options/categories");
}

export function createStoreCategory(body: { name: string; description?: string | null; published?: boolean }) {
  return request<StoreCategory>("/product-options/categories", { method: "POST", headers: json, body: JSON.stringify(body) });
}

export function deleteStoreCategory(id: string) {
  return request<{ deleted: boolean }>(`/product-options/categories/${id}`, { method: "DELETE" });
}

export function getStoreBrands() {
  return request<{ brands: StoreBrand[]; virtual: string[] }>("/product-options/brands");
}

export function createStoreBrand(body: { name: string; description?: string | null; published?: boolean }) {
  return request<StoreBrand>("/product-options/brands", { method: "POST", headers: json, body: JSON.stringify(body) });
}

export function deleteStoreBrand(id: string) {
  return request<{ deleted: boolean }>(`/product-options/brands/${id}`, { method: "DELETE" });
}

export function getStoreCollections() {
  return request<StoreCollection[]>("/store/admin/collections");
}

export function createStoreCollection(body: StoreCollectionInput) {
  return request<StoreCollection>("/store/admin/collections", { method: "POST", headers: json, body: JSON.stringify(body) });
}

export function updateStoreCollection(id: string, body: StoreCollectionInput) {
  return request<StoreCollection>(`/store/admin/collections/${id}`, { method: "PATCH", headers: json, body: JSON.stringify(body) });
}

export function deleteStoreCollection(id: string) {
  return request<{ deleted: boolean }>(`/store/admin/collections/${id}`, { method: "DELETE" });
}

export function getStoreDiscounts() {
  return request<StoreDiscount[]>("/store/admin/discounts");
}

export function createStoreDiscount(body: { code: string; name: string; type: "percent" | "fixed"; value: number; active?: boolean }) {
  return request<StoreDiscount>("/store/admin/discounts", { method: "POST", headers: json, body: JSON.stringify(body) });
}

export function deleteStoreDiscount(id: string) {
  return request<{ deleted: boolean }>(`/store/admin/discounts/${id}`, { method: "DELETE" });
}

export function getStoreOrders() {
  return request<StoreOrderRow[]>("/store/admin/orders");
}

export function getStoreOrder(id: string) {
  return request<StoreOrderRow>(`/store/admin/orders/${id}`);
}

export function deleteStoreOrder(id: string) {
  return request<{ deleted: boolean }>(`/store/admin/orders/${id}`, { method: "DELETE" });
}

export function updateStoreOrderStatus(id: string, status: StoreOrderRow["status"]) {
  return request<StoreOrderRow>(`/store/admin/orders/${id}`, {
    method: "PATCH",
    headers: json,
    body: JSON.stringify({ status }),
  });
}

export type SaleFulfillment = "pending" | "ordered" | "delivered";

export type StoreSettingsView = {
  storeName: string;
  currency: string;
  currencySymbol: string;
  supportEmail: string | null;
  taxPercent: number;
  saleStatus: SaleFulfillment;
  warehouse: { id: string; name: string } | null;
};

export function getStoreSettings() {
  return request<StoreSettingsView>("/store/settings");
}

export function saveStoreSaleSettings(body: { onlineWarehouseId: string | null; saleStatus: SaleFulfillment }) {
  return request<StoreSettingsView>("/store/admin/settings", { method: "PATCH", headers: json, body: JSON.stringify(body) });
}

export function saveStoreSettings(body: {
  storeName?: string;
  currency?: string;
  currencySymbol?: string;
  supportEmail?: string | null;
  taxPercent?: number;
  onlineWarehouseId?: string | null;
}) {
  return request<StoreSettingsView>("/store/admin/settings", { method: "PATCH", headers: json, body: JSON.stringify(body) });
}

export type CompanySettings = {
  company: string;
  phone: string;
  email: string;
  address: string;
  taxDiscountEnabled: boolean;
  allowNegativeSale: boolean;
  assistantEnabled: boolean;
  defaultCustomerId: string | null;
  defaultWarehouseId: string | null;
  language: string;
};

export function getCompanySettings() {
  return request<CompanySettings>("/settings");
}

export function saveCompanySettings(body: CompanySettings) {
  return request<CompanySettings>("/settings", { method: "PUT", headers: json, body: JSON.stringify(body) });
}

export function askAssistant(question: string, locale: string) {
  return request<{ reply: string }>("/assistant/ask", { method: "POST", headers: json, body: JSON.stringify({ question, locale }) });
}

export type LocaleCatalog = { locale: string; version: number; strings: Record<string, string> };

export type LocaleKeysPayload = {
  keys: string[];
  defaults: { en: Record<string, string>; am: Record<string, string> };
};

export function listLocales() {
  return request<string[]>("/i18n/locales");
}

export type AttendanceStatus = "present" | "absent" | "leave" | "half";

export type AttendanceBoard = {
  day: string;
  holiday: string | null;
  rows: { personId: string; personName: string; status: AttendanceStatus; clockIn: string | null; clockOut: string | null }[];
};

export type AttendanceRecord = {
  id: string;
  day: string;
  personId: string;
  personName: string;
  status: AttendanceStatus;
  clockIn: string | null;
  clockOut: string | null;
};

export type LeaveRequest = {
  id: string;
  personId: string;
  personName: string;
  from: string;
  to: string;
  reason: string;
  leaveTypeId: string | null;
  leaveTypeName: string | null;
  paid: boolean;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
};

export type LeaveType = {
  id: string;
  name: string;
  paid: boolean;
  maxDays: number;
  createdAt: string;
};

export type StaffSalary = {
  personId: string;
  personName: string;
  monthlySalary: number;
};

export type PayLine = {
  id: string;
  personId: string;
  personName: string;
  salary: number;
  days: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  halfDays: number;
  unpaidDays: number;
  deduction: number;
  netPay: number;
};

export type PayRunSummary = {
  id: string;
  month: string;
  status: "draft" | "paid";
  staffCount: number;
  totalNet: number;
  createdAt: string;
  paidAt: string | null;
};

export type PayRunDetail = {
  id: string;
  month: string;
  status: "draft" | "paid";
  createdAt: string;
  paidAt: string | null;
  totalNet: number;
  lines: PayLine[];
};

export type Payslip = PayLine & { runId: string; month: string; paidAt: string | null };

export type AttendanceDay = {
  day: string;
  present: number;
  absent: number;
  leave: number;
  half: number;
  marked: number;
  holiday: string | null;
};

export type Holiday = {
  id: string;
  day: string;
  name: string;
};

export function getAttendanceDays() {
  return request<AttendanceDay[]>("/hrm/attendance/days");
}

export function getAttendanceRecords() {
  return request<AttendanceRecord[]>("/hrm/attendance/records");
}

export function getAttendance(day: string) {
  return request<AttendanceBoard>(`/hrm/attendance?day=${encodeURIComponent(day)}`);
}

export function saveAttendance(body: { day: string; lines: { personId: string; status: AttendanceStatus; clockIn?: string | null; clockOut?: string | null }[] }) {
  return request<AttendanceBoard>("/hrm/attendance", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function getHolidays() {
  return request<Holiday[]>("/hrm/holidays");
}

export function createHoliday(body: { name: string; from: string; to: string }) {
  return request<Holiday[]>("/hrm/holidays", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateHoliday(id: string, body: { name: string; from: string }) {
  return request<Holiday>(`/hrm/holidays/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteHoliday(id: string) {
  return request<{ ok: true }>(`/hrm/holidays/${id}`, { method: "DELETE" });
}

export function getLeave() {
  return request<LeaveRequest[]>("/hrm/leave");
}

export function getLeaveTypes() {
  return request<LeaveType[]>("/hrm/leave-types");
}

export function createLeaveType(body: { name: string; paid: boolean; maxDays: number }) {
  return request<LeaveType>("/hrm/leave-types", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateLeaveType(id: string, body: { name: string; paid: boolean; maxDays: number }) {
  return request<LeaveType>(`/hrm/leave-types/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteLeaveType(id: string) {
  return request<{ ok: true }>(`/hrm/leave-types/${id}`, { method: "DELETE" });
}

export function createLeave(body: { personId: string; from: string; to: string; reason: string; leaveTypeId?: string }) {
  return request<LeaveRequest>("/hrm/leave", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateLeave(id: string, body: { personId: string; from: string; to: string; reason: string; leaveTypeId?: string }) {
  return request<LeaveRequest>(`/hrm/leave/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function decideLeave(id: string, status: "approved" | "rejected") {
  return request<LeaveRequest>(`/hrm/leave/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
}

export function deleteLeave(id: string) {
  return request<{ ok: true }>(`/hrm/leave/${id}`, { method: "DELETE" });
}

export function getSalaries() {
  return request<StaffSalary[]>("/hrm/salaries");
}

export function saveSalaries(lines: { personId: string; monthlySalary: number }[]) {
  return request<StaffSalary[]>("/hrm/salaries", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines }),
  });
}

export type PayrollReportLine = {
  id: string;
  month: string;
  status: "draft" | "paid";
  personName: string;
  salary: number;
  days: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  halfDays: number;
  unpaidDays: number;
  deduction: number;
  netPay: number;
};

export function getPayrollReport(from: string, to: string) {
  const query = new URLSearchParams({ from, to });
  return request<PayrollReportLine[]>(`/hrm/payroll/report?${query}`);
}

export function getPayrollRuns() {
  return request<PayRunSummary[]>("/hrm/payroll");
}

export function getPayroll(id: string) {
  return request<PayRunDetail>(`/hrm/payroll/${id}`);
}

export function generatePayroll(month: string) {
  return request<PayRunDetail>("/hrm/payroll", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ month }),
  });
}

export function payPayroll(id: string) {
  return request<PayRunDetail>(`/hrm/payroll/${id}/pay`, { method: "POST" });
}

export function deletePayroll(id: string) {
  return request<{ ok: true }>(`/hrm/payroll/${id}`, { method: "DELETE" });
}

export function getPayslips() {
  return request<Payslip[]>("/hrm/payslips");
}

export function getLocaleKeys() {
  return request<LocaleKeysPayload>("/i18n/keys");
}

export function getLocaleCatalog(locale: string) {
  return request<LocaleCatalog>(`/i18n/catalog?locale=${encodeURIComponent(locale)}`);
}

export function upsertLocale(locale: string, body: { strings: Record<string, string>; name?: string }) {
  return request<{ locale: string; saved: number; name: string | null }>(`/i18n/locales/${encodeURIComponent(locale)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function createLocale(body: { locale: string; strings: Record<string, string>; name?: string }) {
  return request<{ locale: string; saved: number; name: string | null }>("/i18n/locales", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function importLocaleFile(file: File, locale?: string) {
  const body = new FormData();
  body.set("file", file);
  const query = locale ? `?locale=${encodeURIComponent(locale)}` : "";
  return request<{ imported: number; locales: string[] }>(`/i18n/import${query}`, { method: "POST", body });
}

async function downloadI18nFile(path: string, filename: string) {
  const headers = new Headers();
  const slug = await withTenant(headers);
  const response = await fetch(backendUrl(path), { cache: "no-store", credentials: "include", headers });
  sameStock(response, slug);
  if (!response.ok) throw new Error(await readError(response));
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadLocaleTemplate() {
  return downloadI18nFile("/i18n/template", "zemen-i18n-template.csv");
}

export function downloadLocaleKeysExcel() {
  return downloadI18nFile("/i18n/export", "zemen-translation-keys.xls");
}

export async function downloadExport(body: { format: "pdf" | "excel"; title: string; filename: string; headers: string[]; rows: string[][] }) {
  const headers = new Headers({ "Content-Type": "application/json" });
  let slug: string;
  try {
    slug = await withTenant(headers);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Open this stock from its address.";
    pushAlert("error", message);
    throw new Error(message);
  }
  const response = await fetch(backendUrl("/exports"), {
    method: "POST",
    cache: "no-store",
    credentials: "include",
    headers,
    body: JSON.stringify(body),
  });
  sameStock(response, slug);
  if (!response.ok) throw new Error(await readError(response));
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = body.filename;
  link.click();
  URL.revokeObjectURL(url);
}
