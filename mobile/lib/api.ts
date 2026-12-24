import { apiUrl } from "@/lib/config";
import { ApiError, onPackageExpired, request } from "@/lib/http";

export { ApiError, onPackageExpired, request };

export type Warehouse = {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
  zipCode?: string | null;
};
export type PersonRole = "supplier" | "customer" | "user";
export type PaymentStatus = "pending" | "partial" | "paid";

export type Person = {
  id: string;
  role: PersonRole;
  name: string;
  phone: string | null;
  email: string | null;
  telegramUsername?: string | null;
  due: number;
  returnDue?: number;
  allWarehouses?: boolean;
  warehouseIds?: string[];
  warehouseId?: string | null;
  warehouseName?: string | null;
  permissionGroupId?: string | null;
  owner?: boolean;
};

import type { PermissionMap } from "@/lib/permissions";

export type { PermissionGroup } from "@/lib/permissions";

export type Product = {
  id: string;
  name: string;
  genericName: string | null;
  code: string;
  cost: number;
  price: number;
  unit: string;
  purchaseUnit?: string;
  salesUnit?: string;
  discount?: number;
  orderTax?: number;
  taxType?: "inclusive" | "exclusive";
  category: string | null;
  brand: string | null;
  stockAlert: number | null;
  imageUrl: string | null;
  imageUrls?: string[];
  model?: string | null;
  barcodeSymbology?: string | null;
  featured?: boolean;
  hasCommission?: boolean;
  commissionType?: "percent" | "fixed" | null;
  commissionValue?: number | null;
  note?: string | null;
  warehouseId: string;
  warehouseName: string;
  totalQty: number;
  stocks: { warehouseId: string; warehouseName: string; qty: number; confirmedQty?: number; tracked: boolean; stockAlert?: number | null }[];
};

export type TradeLine = {
  productId: string;
  productName: string;
  productCode?: string;
  qty: number;
  unit?: string;
  unitPrice: number;
  discount: number;
  tax?: number;
  taxType?: "inclusive" | "exclusive";
  lineTotal?: number;
};

export type Trade = {
  id: string;
  reference: string;
  partyId?: string;
  partyName: string;
  warehouseId?: string;
  warehouseName: string;
  lines: TradeLine[];
  discount?: number;
  grandTotal: number;
  paidAmount: number;
  due: number;
  paymentStatus: PaymentStatus;
  fulfillmentStatus?: string;
  notes?: string | null;
  date: string;
  returned?: boolean;
  syncStatus?: string;
  confirmation?: "local" | "server";
};

export type ExpenseCategory = { id: string; name: string };

export type Expense = {
  id: string;
  reference: string;
  categoryId?: string;
  categoryName: string;
  warehouseId?: string;
  warehouseName: string;
  amount: number;
  paymentMethod?: "cash" | "bank";
  date: string | null;
  startDate?: string | null;
  endDate?: string | null;
  details: string | null;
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
    date?: string;
  }[];
};

export type NamedRecord = {
  id: string;
  reference?: string;
  name?: string;
  partyId?: string;
  partyName?: string;
  warehouseId?: string;
  warehouseName?: string;
  fromWarehouseId?: string;
  toWarehouseId?: string;
  fromWarehouseName?: string;
  toWarehouseName?: string;
  status?: string;
  paymentStatus?: PaymentStatus;
  grandTotal?: number;
  amount?: number;
  date?: string;
  validUntil?: string | null;
  createdAt?: string;
  added?: number;
  reduced?: number;
};

export type Bank = {
  id: string;
  name: string;
  accountNumber: string | null;
  kind?: "bank" | "cash";
  openingBalance: number;
  balance: number;
};

export type LedgerTransaction = {
  id: string;
  source: string;
  reference: string;
  partyName: string;
  method: "cash" | "bank";
  bankId: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  accountKind?: "bank" | "cash" | null;
  payslipUrl: string | null;
  direction: "in" | "out";
  amount: number;
  createdAt: string;
};

export type TradeInput = {
  partyId: string;
  warehouseId: string;
  paymentStatus: PaymentStatus;
  paymentMethod?: "cash" | "bank" | null;
  bankId?: string | null;
  payslipUrl?: string | null;
  paidAmount?: number;
  fulfillmentStatus?: string;
  discount?: number;
  notes?: string | null;
  date: string;
  payments?: { paymentMethod: "cash" | "bank"; amount: number; bankId?: string | null; payslipUrl?: string | null }[];
  lines: { productId: string; qty: number; unitPrice: number; discount: number; unit?: string; tax?: number; taxType?: "inclusive" | "exclusive" }[];
};

export function imageSrc(imageUrl: string | null) {
  if (!imageUrl) return null;
  if (imageUrl.startsWith("http")) return imageUrl;
  return `${apiUrl()}${imageUrl}`;
}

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

function withQuery(path: string, params?: ListFilterParams) {
  if (!params) return path;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (!value) continue;
    query.set(key, value);
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

export type PackageModule =
  | "products"
  | "store"
  | "adjustment"
  | "production"
  | "quotations"
  | "purchases"
  | "sales"
  | "sales-return"
  | "purchase-return"
  | "transfer"
  | "expenses"
  | "accounting"
  | "people"
  | "hrm"
  | "sms"
  | "reports"
  | "ai";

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

async function local() {
  return import("@/lib/offline/gateway");
}

export type StaffAccess = {
  owner: boolean;
  actorId: string | null;
  permissions: PermissionMap;
  allWarehouses: boolean;
  warehouseIds: string[];
};

/** What the signed-in person may do, or null on a phone that has never been able to ask. */
export async function getAccess() {
  return (await local()).localAccess();
}

export async function getEntitlements() {
  return (await local()).localEntitlements();
}

export async function getWarehouses() {
  return (await local()).localWarehouses();
}

export async function getProducts() {
  return (await local()).localProducts();
}

export async function getProduct(id: string) {
  return (await local()).localProduct(id);
}

export async function getPeople(role?: PersonRole) {
  return (await local()).localPeople(role);
}

export async function getSales() {
  return (await local()).localSales();
}

export async function getSale(id: string) {
  return (await local()).localSale(id);
}

export async function createSale(body: TradeInput) {
  return (await local()).writeSale(body);
}

export async function addSalePayment(id: string, body: { amount: number; paymentMethod: "cash" | "bank"; bankId?: string | null; payslipUrl?: string | null }) {
  return (await local()).paySale(id, body);
}

export async function updateSale(id: string, body: TradeInput) {
  return (await local()).writeSale(body, id);
}

export async function deleteSale(id: string) {
  return (await local()).removeSale(id);
}

export async function getSalePayments(id: string) {
  return (await local()).localSalePayments(id);
}

export async function getPurchases() {
  return (await local()).localPurchases();
}

export async function getPurchase(id: string) {
  return (await local()).localPurchase(id);
}

export async function createPurchase(body: TradeInput) {
  return (await local()).writePurchase(body);
}

export async function updatePurchase(id: string, body: TradeInput) {
  return (await local()).writePurchase(body, id);
}

export async function deletePurchase(id: string) {
  return (await local()).removePurchase(id);
}

export async function getPurchasePayments(id: string) {
  return (await local()).localPurchasePayments(id);
}

export async function addPurchasePayment(id: string, body: { amount: number; paymentMethod: "cash" | "bank"; bankId?: string | null; payslipUrl?: string | null }) {
  return (await local()).payPurchase(id, body);
}

export function getExpenses(params?: ListFilterParams) {
  return request<Expense[]>(withQuery("/expenses", params));
}

export function getExpenseCategories() {
  return request<ExpenseCategory[]>("/expense-categories");
}

export function createExpense(body: {
  categoryId: string;
  warehouseId: string;
  amount: number;
  paymentMethod: "cash";
  schedule: "fixed";
  date: string;
  details?: string | null;
}) {
  return request<Expense>("/expenses", { method: "POST", body: JSON.stringify(body) });
}

export async function getDashboard(query: { from: string; to: string; warehouseId?: string }) {
  return (await local()).localDashboardReport(query);
}

export async function createProduct(body: {
  name: string;
  code: string;
  unit: string;
  purchaseUnit?: string;
  salesUnit?: string;
  discount?: string;
  orderTax?: string;
  taxType?: string;
  cost: string;
  price: string;
  warehouseId: string;
  initialQty: string;
  category?: string;
  brand?: string;
}) {
  return (await local()).writeProduct(body);
}

export type WarehouseInput = {
  name: string;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
  zipCode?: string | null;
};

export async function createWarehouse(body: WarehouseInput) {
  return (await local()).writeWarehouse(body);
}

export async function updateWarehouse(id: string, body: WarehouseInput) {
  return (await local()).writeWarehouse(body, id);
}

export async function deleteWarehouse(id: string) {
  return (await local()).dropWarehouse(id);
}

export async function getAdjustments(params?: ListFilterParams) {
  return (await local()).localAdjustments(params);
}

export function getQuotations(params?: ListFilterParams) {
  return request<NamedRecord[]>(withQuery("/quotations", params));
}

export async function getTransfers(params?: ListFilterParams) {
  return (await local()).localTransfers(params);
}

export async function getSaleReturns() {
  return (await local()).localSaleReturns();
}

export async function getPurchaseReturns() {
  return (await local()).localPurchaseReturns();
}

export async function getTransactions() {
  return (await local()).localTransactions();
}

export async function getBanks() {
  return (await local()).localBanks();
}

export async function createBank(body: { name: string; accountNumber?: string; openingBalance?: number }) {
  return (await local()).writeBank(body);
}

export async function deleteBank(id: string) {
  return (await local()).dropBank(id);
}

export async function getLedger(params?: { bankId?: string }) {
  return (await local()).localLedger(params?.bankId);
}

export async function getUnits() {
  return (await local()).localUnits();
}

export async function uploadPayslip(file: { uri: string; name: string; mimeType?: string }) {
  const body = new FormData();
  body.append("file", { uri: file.uri, name: file.name, type: file.mimeType || "image/jpeg" } as unknown as Blob);
  return request<{ url: string }>("/transactions/payslip", { method: "POST", body });
}

export type PersonInput = {
  role: PersonRole;
  name: string;
  phone?: string | null;
  email?: string | null;
  telegramUsername?: string | null;
  password?: string | null;
  warehouseId?: string | null;
  warehouseIds?: string[];
  allWarehouses?: boolean;
  permissionGroupId?: string | null;
};

export async function createPerson(body: PersonInput) {
  return (await local()).writePerson(body);
}

export async function updatePerson(id: string, body: Omit<PersonInput, "role"> & { role?: PersonRole }) {
  return (await local()).writePerson({ ...body, role: body.role ?? "customer" }, id);
}

export async function deletePerson(id: string) {
  return (await local()).dropPerson(id);
}

export function createExpenseCategory(name: string) {
  return request<ExpenseCategory>("/expense-categories", { method: "POST", body: JSON.stringify({ name }) });
}

export function deleteExpenseCategory(id: string) {
  return request<{ deleted: boolean }>(`/expense-categories/${id}`, { method: "DELETE" });
}

export async function createAdjustment(body: {
  warehouseId: string;
  date?: string | null;
  notes?: string | null;
  lines: { productId: string; actualQty: number }[];
}) {
  return (await local()).writeAdjustment(body);
}

export function createQuotation(body: {
  partyId: string;
  warehouseId: string;
  notes?: string | null;
  validUntil?: string | null;
  lines: { productId: string; qty: number; unitPrice: number; discount: number }[];
}) {
  return request<NamedRecord>("/quotations", { method: "POST", body: JSON.stringify(body) });
}

export async function createTransfer(body: {
  fromWarehouseId: string;
  toWarehouseId: string;
  receiverId: string;
  date?: string | null;
  notes?: string | null;
  discount?: number;
  orderTax?: number;
  shipping?: number;
  lines: { productId: string; qty: number; unitCost?: number; discount?: number; tax?: number }[];
}) {
  return (await local()).writeTransfer(body);
}

export type CompanySettings = {
  company: string;
  phone: string;
  email: string;
  address: string;
  taxDiscountEnabled: boolean;
  allowNegativeSale: boolean;
  defaultCustomerId: string | null;
  defaultWarehouseId: string | null;
};

export async function getCompanySettings() {
  return (await local()).localSettings();
}

export async function saveCompanySettings(body: CompanySettings) {
  return (await local()).writeSettings(body);
}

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
  partyName: string;
  warehouseId: string;
  warehouseName: string;
  lines: ReturnSourceLine[];
};

export async function getSaleReturnSource(sourceId: string) {
  return (await local()).localReturnSource("sale", sourceId);
}

export async function getPurchaseReturnSource(sourceId: string) {
  return (await local()).localReturnSource("purchase", sourceId);
}

export async function createSaleReturn(body: { sourceId: string; notes?: string | null; lines: { productId: string; qty: number }[] }) {
  return (await local()).writeReturn("sale", body);
}

export async function createPurchaseReturn(body: { sourceId: string; notes?: string | null; lines: { productId: string; qty: number }[] }) {
  return (await local()).writeReturn("purchase", body);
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

export type AttendanceDay = {
  day: string;
  present: number;
  absent: number;
  leave: number;
  half: number;
  marked: number;
  holiday: string | null;
};

export type LeaveType = { id: string; name: string; paid: boolean; maxDays: number; createdAt: string };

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

export type Holiday = { id: string; day: string; name: string };

export type StaffSalary = { personId: string; personName: string; monthlySalary: number };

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

export function getAttendanceDays() {
  return request<AttendanceDay[]>("/hrm/attendance/days");
}

export function getAttendanceRecords() {
  return request<AttendanceRecord[]>("/hrm/attendance/records");
}

export function getAttendance(day: string) {
  return request<AttendanceBoard>(`/hrm/attendance?day=${encodeURIComponent(day)}`);
}

export function saveAttendance(body: {
  day: string;
  lines: { personId: string; status: AttendanceStatus; clockIn?: string | null; clockOut?: string | null }[];
}) {
  return request<AttendanceBoard>("/hrm/attendance", { method: "PUT", body: JSON.stringify(body) });
}

export function getLeaveTypes() {
  return request<LeaveType[]>("/hrm/leave-types");
}

export function createLeaveType(body: { name: string; paid: boolean; maxDays: number }) {
  return request<LeaveType>("/hrm/leave-types", { method: "POST", body: JSON.stringify(body) });
}

export function updateLeaveType(id: string, body: { name: string; paid: boolean; maxDays: number }) {
  return request<LeaveType>(`/hrm/leave-types/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteLeaveType(id: string) {
  return request<{ ok: true }>(`/hrm/leave-types/${id}`, { method: "DELETE" });
}

export function getLeave() {
  return request<LeaveRequest[]>("/hrm/leave");
}

export function createLeave(body: { personId: string; leaveTypeId: string; from: string; to: string; reason: string }) {
  return request<LeaveRequest>("/hrm/leave", { method: "POST", body: JSON.stringify(body) });
}

export function updateLeave(id: string, body: { personId: string; leaveTypeId: string; from: string; to: string; reason: string }) {
  return request<LeaveRequest>(`/hrm/leave/${id}`, { method: "PUT", body: JSON.stringify(body) });
}

export function decideLeave(id: string, status: "approved" | "rejected") {
  return request<LeaveRequest>(`/hrm/leave/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
}

export function deleteLeave(id: string) {
  return request<{ ok: true }>(`/hrm/leave/${id}`, { method: "DELETE" });
}

export function getHolidays() {
  return request<Holiday[]>("/hrm/holidays");
}

export function createHoliday(body: { name: string; from: string; to: string }) {
  return request<Holiday[]>("/hrm/holidays", { method: "POST", body: JSON.stringify(body) });
}

export function updateHoliday(id: string, body: { name: string; from: string }) {
  return request<Holiday>(`/hrm/holidays/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteHoliday(id: string) {
  return request<{ ok: true }>(`/hrm/holidays/${id}`, { method: "DELETE" });
}

export function getSalaries() {
  return request<StaffSalary[]>("/hrm/salaries");
}

export function saveSalaries(lines: { personId: string; monthlySalary: number }[]) {
  return request<StaffSalary[]>("/hrm/salaries", { method: "PUT", body: JSON.stringify({ lines }) });
}

export function getPayrollRuns() {
  return request<PayRunSummary[]>("/hrm/payroll");
}

export function getPayroll(id: string) {
  return request<PayRunDetail>(`/hrm/payroll/${id}`);
}

export function generatePayroll(month: string) {
  return request<PayRunDetail>("/hrm/payroll", { method: "POST", body: JSON.stringify({ month }) });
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
