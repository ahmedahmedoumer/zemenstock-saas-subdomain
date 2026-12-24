import type {
  Bank,
  CompanySettings,
  DashboardReport,
  Entitlements,
  LedgerTransaction,
  ListFilterParams,
  NamedRecord,
  Person,
  PersonInput,
  PersonRole,
  Product,
  ReturnSource,
  Trade,
  TradeInput,
  Warehouse,
  WarehouseInput,
} from "@/lib/api";
import { lastSeenTenantId, request } from "@/lib/http";
import {
  cacheEntitlements,
  createLocalProduct,
  findProductByBarcode,
  getLocalProduct,
  listPeople,
  listProducts,
  listUnits,
  listWarehouses,
  readCompanySettings,
  readEntitlements,
  removePerson,
  removeWarehouse,
  savePerson,
  saveWarehouse,
  writeCompanySettings,
  type ProductWrite,
} from "@/lib/offline/catalog-store";
import { assertAllowed, readAccess, refreshAccess } from "@/lib/offline/access";
import { bindTenant, currentSession, requireDatabase } from "@/lib/offline/context";
import { isOnline } from "@/lib/offline/connectivity";
import { synchronize } from "@/lib/offline/engine";
import {
  createLocalAdjustment,
  createLocalReturn,
  createLocalTransfer,
  listAdjustments,
  listReturns,
  listTransfers,
  returnSource,
} from "@/lib/offline/records-store";
import { restoreOfflineSession } from "@/lib/offline/session";
import {
  addTradePayment,
  deleteTrade,
  getTrade,
  listBanks,
  listLedger,
  listTradePayments,
  listTrades,
  localDashboard,
  removeBank,
  saveBank,
  saveTrade,
} from "@/lib/offline/trade-store";
import { readTenantSlug } from "@/lib/tenant";

let bootstrappedFor: string | null = null;

export async function prepareLocalStore() {
  const slug = currentSession()?.slug || (await readTenantSlug());
  if (!slug) throw new Error("Enter the stock address.");
  await restoreOfflineSession(slug);
  await bindTenant({
    slug,
    tenantId: currentSession()?.tenantId || lastSeenTenantId(),
    userId: currentSession()?.userId,
    email: currentSession()?.email,
  });
  await requireDatabase();
}

async function ready() {
  await prepareLocalStore();
  const slug = currentSession()?.slug ?? "";
  if (bootstrappedFor !== slug && isOnline()) {
    const { db, session } = await requireDatabase();
    const meta = await db.get<{ last_synced_at: string | null }>(
      "SELECT last_synced_at FROM sync_metadata WHERE tenant_id = ? OR tenant_id = ?",
      [session.tenantId, session.slug],
    );
    if (!meta?.last_synced_at) await synchronize("bootstrap");
    const refreshed = await db.get<{ last_synced_at: string | null }>(
      "SELECT last_synced_at FROM sync_metadata WHERE tenant_id = ? OR tenant_id = ?",
      [session.tenantId, session.slug],
    );
    if (refreshed?.last_synced_at) bootstrappedFor = slug;
  }
}

export async function localProducts() {
  await ready();
  return listProducts();
}

export async function localProduct(id: string) {
  await ready();
  return getLocalProduct(id);
}

export async function localProductByCode(code: string) {
  await ready();
  return findProductByBarcode(code);
}

export async function localWarehouses() {
  await ready();
  return listWarehouses();
}

export async function localPeople(role?: PersonRole) {
  await ready();
  return listPeople(role);
}

export async function localUnits() {
  await ready();
  return listUnits();
}

export async function localSales() {
  await ready();
  return listTrades("sale");
}

export async function localSale(id: string) {
  await ready();
  return getTrade("sale", id);
}

export async function localPurchases() {
  await ready();
  return listTrades("purchase");
}

export async function localPurchase(id: string) {
  await ready();
  return getTrade("purchase", id);
}

export async function localDashboardReport(query: { from: string; to: string; warehouseId?: string }): Promise<DashboardReport> {
  await ready();
  return localDashboard(query);
}

export async function localAdjustments(params?: ListFilterParams) {
  await ready();
  return listAdjustments(params);
}

export async function localTransfers(params?: ListFilterParams) {
  await ready();
  return listTransfers(params);
}

export async function localSaleReturns() {
  await ready();
  return listReturns("sale");
}

export async function localPurchaseReturns() {
  await ready();
  return listReturns("purchase");
}

export async function localBanks() {
  await ready();
  return listBanks();
}

export async function localLedger(bankId?: string) {
  await ready();
  return listLedger(bankId);
}

export async function localTransactions(): Promise<NamedRecord[]> {
  const rows = await localLedger();
  return rows.map((row) => ({
    id: row.id,
    reference: row.reference,
    partyName: row.partyName,
    amount: row.amount,
    date: row.createdAt.slice(0, 10),
    createdAt: row.createdAt,
  }));
}

export async function localSettings() {
  await ready();
  return readCompanySettings();
}

export async function localAccess() {
  await prepareLocalStore();
  if (!isOnline()) return readAccess();
  return refreshAccess().catch(() => readAccess());
}

export async function localEntitlements(): Promise<Entitlements> {
  await prepareLocalStore();
  if (isOnline()) {
    try {
      const remote = await request<Entitlements>("/entitlements");
      await cacheEntitlements(remote);
      if (lastSeenTenantId()) {
        await bindTenant({
          slug: currentSession()?.slug || (await readTenantSlug()) || "",
          tenantId: lastSeenTenantId(),
          userId: currentSession()?.userId,
          email: currentSession()?.email,
        });
      }
      return remote;
    } catch {
      return readEntitlements();
    }
  }
  return readEntitlements();
}

export async function localSalePayments(id: string) {
  await ready();
  return listTradePayments("sale", id);
}

export async function localPurchasePayments(id: string) {
  await ready();
  return listTradePayments("purchase", id);
}

export async function localReturnSource(kind: "sale" | "purchase", sourceId: string): Promise<ReturnSource> {
  await ready();
  return returnSource(kind, sourceId);
}

export async function writeProduct(body: ProductWrite): Promise<Product> {
  await prepareLocalStore();
  await assertAllowed("products", "create");
  return createLocalProduct(body);
}

export async function writeSale(body: TradeInput, editingId?: string): Promise<Trade> {
  await prepareLocalStore();
  await assertAllowed("sales", editingId ? "edit" : "create");
  return saveTrade("sale", body, editingId);
}

export async function writePurchase(body: TradeInput, editingId?: string): Promise<Trade> {
  await prepareLocalStore();
  await assertAllowed("purchases", editingId ? "edit" : "create");
  return saveTrade("purchase", body, editingId);
}

export async function removeSale(id: string) {
  await prepareLocalStore();
  await assertAllowed("sales", "delete");
  return deleteTrade("sale", id);
}

export async function removePurchase(id: string) {
  await prepareLocalStore();
  await assertAllowed("purchases", "delete");
  return deleteTrade("purchase", id);
}

export async function paySale(id: string, body: { amount: number; paymentMethod: "cash" | "bank"; bankId?: string | null; payslipUrl?: string | null }) {
  await prepareLocalStore();
  await assertAllowed("sales", "edit");
  return addTradePayment("sale", id, body);
}

export async function payPurchase(id: string, body: { amount: number; paymentMethod: "cash" | "bank"; bankId?: string | null; payslipUrl?: string | null }) {
  await prepareLocalStore();
  await assertAllowed("purchases", "edit");
  return addTradePayment("purchase", id, body);
}

export async function writeWarehouse(body: WarehouseInput, id?: string): Promise<Warehouse> {
  await prepareLocalStore();
  await assertAllowed("setting", id ? "edit" : "create");
  return saveWarehouse(body, id);
}

export async function dropWarehouse(id: string) {
  await prepareLocalStore();
  await assertAllowed("setting", "delete");
  return removeWarehouse(id);
}

export async function writePerson(body: PersonInput, id?: string): Promise<Person> {
  await prepareLocalStore();
  await assertAllowed("people", id ? "edit" : "create");
  if (body.role === "user") await assertAllowed("user-role", id ? "edit" : "create");
  return savePerson(body, id);
}

export async function dropPerson(id: string) {
  await prepareLocalStore();
  await assertAllowed("people", "delete");
  return removePerson(id);
}

export async function writeBank(body: { name: string; accountNumber?: string; openingBalance?: number }): Promise<Bank> {
  await prepareLocalStore();
  await assertAllowed("accounting", "create");
  return saveBank(body);
}

export async function dropBank(id: string) {
  await prepareLocalStore();
  await assertAllowed("accounting", "delete");
  return removeBank(id);
}

export async function writeSettings(body: CompanySettings) {
  await prepareLocalStore();
  await assertAllowed("setting", "edit");
  return writeCompanySettings(body);
}

export async function writeAdjustment(body: {
  warehouseId: string;
  date?: string | null;
  notes?: string | null;
  lines: { productId: string; actualQty: number }[];
}) {
  await prepareLocalStore();
  await assertAllowed("adjustment", "create");
  return createLocalAdjustment(body);
}

export async function writeTransfer(body: {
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
  await prepareLocalStore();
  await assertAllowed("transfer", "create");
  return createLocalTransfer(body);
}

export async function writeReturn(kind: "sale" | "purchase", body: { sourceId: string; notes?: string | null; lines: { productId: string; qty: number }[] }) {
  await prepareLocalStore();
  await assertAllowed(kind === "sale" ? "sales-return" : "purchase-return", "create");
  return createLocalReturn(kind, body);
}

export type { LedgerTransaction };
