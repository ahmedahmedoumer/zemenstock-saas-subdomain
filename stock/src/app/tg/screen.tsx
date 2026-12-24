import { notFound, redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import BankDetailPage from "@/app/accounting/[id]/page";
import { AccountingView } from "@/components/accounting-view";
import { AdjustmentDetail, AdjustmentForm, AdjustmentList } from "@/components/adjustment-view";
import { ProductionDetail, ProductionForm, ProductionList, ProductionReport, RecipeForm, RecipeList } from "@/components/production-view";
import { SectionFrame } from "@/components/section-frame";
import { DashboardView } from "@/components/dashboard-view";
import { ExpenseForm } from "@/components/expense-form";
import { ExpenseCategoriesView, ExpensesView } from "@/components/expenses-view";
import { AttendanceReport, LeaveReport, PayrollReport } from "@/components/hrm-reports";
import { AttendanceList, LeaveList, PayrollList, PayslipBoard } from "@/components/hrm-view";
import { HrmSection } from "@/components/hrm-section";
import { PaymentsView } from "@/components/payments-view";
import { PeopleView } from "@/components/people-view";
import { PosView } from "@/components/pos-view";
import { ProductDetail } from "@/components/product-detail";
import { ProductEditor } from "@/components/product-editor";
import { ProductSection } from "@/components/product-section";
import { ProductsView } from "@/components/products-view";
import { QuotationDetail, QuotationForm, QuotationList } from "@/components/quotation-view";
import { ReportsView } from "@/components/reports-view";
import { ReturnDetail } from "@/components/return-detail";
import { ReturnForm } from "@/components/return-form";
import { ReturnList } from "@/components/return-list";
import { RoleForm } from "@/components/role-form";
import { SettingsView } from "@/components/settings-view";
import { SmsView } from "@/components/sms-view";
import { StockProductReport } from "@/components/stock-report";
import {
  CollectionCreateView,
  CollectionEditView,
  CollectionsView,
  OptionCreateView,
  OptionsView,
  OrderDetailView,
  OrdersView,
} from "@/components/store-catalog-view";
import { StoreManageView } from "@/components/store-manage-view";
import { StoreSection } from "@/components/store-section";
import { TradeDetail } from "@/components/trade-detail";
import { TradeForm } from "@/components/trade-form";
import { TradeList } from "@/components/trade-list";
import { TransferForm, TransferView } from "@/components/transfer-view";
import CustomerScreenPage from "@/app/pos/customer/page";
import PrintLabelsPage from "@/app/products/labels/page";
import NewSalePage from "@/app/sales/new/page";
import { productionSections } from "@/lib/section-nav";

export function renderTelegramPath(path: string): ReactNode {
  if (path === "/") return <DashboardView />;
  if (path === "/products" || path.startsWith("/products/")) return <ProductSection>{renderProducts(path)}</ProductSection>;
  if (path === "/store" || path.startsWith("/store/")) return <StoreSection>{renderStore(path)}</StoreSection>;
  if (path === "/sales" || path.startsWith("/sales/")) return renderSales(path);
  if (path === "/purchases" || path.startsWith("/purchases/")) return renderPurchases(path);
  if (path === "/sales-return" || path.startsWith("/sales-return/")) return renderReturn(path, "sale");
  if (path === "/purchases-return" || path.startsWith("/purchases-return/")) return renderReturn(path, "purchase");
  if (path === "/adjustment" || path.startsWith("/adjustment/")) return renderAdjustment(path);
  if (path === "/production" || path.startsWith("/production/")) return renderProduction(path);
  if (path === "/quotations" || path.startsWith("/quotations/")) return renderQuotations(path);
  if (path === "/transfer" || path.startsWith("/transfer/")) return renderTransfer(path);
  if (path === "/expenses") return <ExpensesView />;
  if (path === "/expenses/categories") return <ExpenseCategoriesView />;
  if (path === "/expenses/new") return <ExpenseForm />;
  if (path === "/accounting") return <AccountingView />;
  const account = path.match(/^\/accounting\/([^/]+)$/);
  if (account) return <BankDetailPage accountId={account[1]} />;
  if (path === "/people") return <PeopleView />;
  if (path === "/hrm" || path.startsWith("/hrm/")) {
    return <HrmSection>{renderHrm(path)}</HrmSection>;
  }
  if (path === "/settings") return <SettingsView />;
  if (path === "/settings/permissions/new") return <RoleForm />;
  const role = path.match(/^\/settings\/permissions\/([^/]+)$/);
  if (role) return <RoleForm roleId={role[1]} />;
  if (path === "/sms") return <SmsView />;
  if (path === "/reports") redirect("/tg/reports/pay-purchase");
  const stockProduct = path.match(/^\/reports\/stock\/([^/]+)$/);
  if (stockProduct) return <StockProductReport productId={stockProduct[1]} />;
  if (path.startsWith("/reports/")) return <ReportsView />;
  if (path === "/purchase-payments") return <PaymentsView kind="purchase" />;
  if (path === "/sales-payments") return <PaymentsView kind="sale" />;
  if (path === "/pos") return <PosView />;
  if (path === "/pos/customer") return <CustomerScreenPage />;
  notFound();
}

function renderHrm(path: string) {
  if (path === "/hrm/attendance/new") return <Suspense fallback={null}><AttendanceList startCreate /></Suspense>;
  if (path === "/hrm/attendance/report") return <AttendanceReport />;
  if (path === "/hrm/leave/new") return <LeaveList startCreate />;
  if (path === "/hrm/leave/report") return <LeaveReport />;
  if (path === "/hrm/leave") return <LeaveList />;
  if (path === "/hrm/payroll/new") return <PayrollList startCreate />;
  if (path === "/hrm/payroll/report") return <PayrollReport />;
  if (path === "/hrm/payroll/payslips") return <PayslipBoard />;
  if (path === "/hrm/payroll") return <PayrollList />;
  return <Suspense fallback={null}><AttendanceList /></Suspense>;
}

function renderProducts(path: string) {
  if (path === "/products") return <ProductsView />;
  if (path === "/products/new") return <ProductEditor />;
  if (path === "/products/labels") return <PrintLabelsPage />;
  if (path === "/products/options") return <OptionsView />;
  if (path === "/products/options/brands/new") return <OptionCreateView kind="brands" />;
  if (path === "/products/options/categories/new") return <OptionCreateView kind="categories" />;
  if (path === "/products/options/discounts/new") return <OptionCreateView kind="discounts" />;
  if (path === "/products/options/units/new") return <OptionCreateView kind="units" />;
  if (path === "/products/collections") redirect("/tg/store/collections");
  if (path === "/products/collections/new") redirect("/tg/store/collections/new");
  if (path === "/products/orders") redirect("/tg/store/orders");
  const edit = path.match(/^\/products\/([^/]+)\/edit$/);
  if (edit) return <ProductEditor id={edit[1]} />;
  const detail = path.match(/^\/products\/([^/]+)$/);
  if (detail) return <ProductDetail id={detail[1]} />;
  notFound();
}

function renderStore(path: string) {
  if (path === "/store") return <StoreManageView />;
  if (path === "/store/collections") return <CollectionsView />;
  if (path === "/store/collections/new") return <CollectionCreateView />;
  if (path === "/store/orders") return <OrdersView />;
  const collection = path.match(/^\/store\/collections\/([^/]+)$/);
  if (collection) return <CollectionEditView collectionId={collection[1]} />;
  const order = path.match(/^\/store\/orders\/([^/]+)$/);
  if (order) return <OrderDetailView orderId={order[1]} />;
  notFound();
}

function renderSales(path: string) {
  if (path === "/sales") return <TradeList kind="sale" />;
  if (path === "/sales/new") return <NewSalePage />;
  if (path === "/sales/drafts") {
    return <TradeList kind="sale" onlyFulfillment="pending" heading="Draft list" createHref="/sales/drafts/new" createLabel="Create Draft" />;
  }
  if (path === "/sales/drafts/new") return <TradeForm kind="sale" initialFulfillment="pending" heading="Create draft" />;
  const edit = path.match(/^\/sales\/([^/]+)\/edit$/);
  if (edit) return <TradeForm kind="sale" documentId={edit[1]} />;
  const detail = path.match(/^\/sales\/([^/]+)$/);
  if (detail && detail[1] !== "drafts") return <TradeDetail kind="sale" id={detail[1]} />;
  notFound();
}

function renderPurchases(path: string) {
  if (path === "/purchases") return <TradeList kind="purchase" />;
  if (path === "/purchases/new") return <TradeForm kind="purchase" />;
  const edit = path.match(/^\/purchases\/([^/]+)\/edit$/);
  if (edit) return <TradeForm kind="purchase" documentId={edit[1]} />;
  const detail = path.match(/^\/purchases\/([^/]+)$/);
  if (detail) return <TradeDetail kind="purchase" id={detail[1]} />;
  notFound();
}

function renderReturn(path: string, kind: "sale" | "purchase") {
  const base = kind === "sale" ? "/sales-return" : "/purchases-return";
  if (path === base) return <ReturnList kind={kind} />;
  if (path === `${base}/new`) return <ReturnForm kind={kind} />;
  const edit = path.match(new RegExp(`^${base}/([^/]+)/edit$`));
  if (edit) return <ReturnForm kind={kind} returnId={edit[1]} />;
  const detail = path.match(new RegExp(`^${base}/([^/]+)$`));
  if (detail) return <ReturnDetail kind={kind} id={detail[1]} />;
  notFound();
}

function renderAdjustment(path: string) {
  if (path === "/adjustment") return <AdjustmentList />;
  if (path === "/adjustment/new") return <AdjustmentForm />;
  const edit = path.match(/^\/adjustment\/([^/]+)\/edit$/);
  if (edit) return <AdjustmentForm documentId={edit[1]} />;
  const detail = path.match(/^\/adjustment\/([^/]+)$/);
  if (detail) return <AdjustmentDetail id={detail[1]} />;
  notFound();
}

function renderProduction(path: string) {
  return <SectionFrame nodes={productionSections}>{renderProductionPage(path)}</SectionFrame>;
}

function renderProductionPage(path: string) {
  if (path === "/production") return <ProductionList />;
  if (path === "/production/new") return <ProductionForm />;
  if (path === "/production/report") return <ProductionReport />;
  if (path === "/production/recipes") return <RecipeList />;
  if (path === "/production/recipes/new") return <RecipeForm />;
  const recipeEdit = path.match(/^\/production\/recipes\/([^/]+)\/edit$/);
  if (recipeEdit) return <RecipeForm documentId={recipeEdit[1]} />;
  const edit = path.match(/^\/production\/([^/]+)\/edit$/);
  if (edit) return <ProductionForm documentId={edit[1]} />;
  const detail = path.match(/^\/production\/([^/]+)$/);
  if (detail) return <ProductionDetail id={detail[1]} />;
  notFound();
}

function renderQuotations(path: string) {
  if (path === "/quotations") return <QuotationList />;
  if (path === "/quotations/new") return <QuotationForm />;
  const edit = path.match(/^\/quotations\/([^/]+)\/edit$/);
  if (edit) return <QuotationForm documentId={edit[1]} />;
  const detail = path.match(/^\/quotations\/([^/]+)$/);
  if (detail) return <QuotationDetail id={detail[1]} />;
  notFound();
}

function renderTransfer(path: string) {
  if (path === "/transfer") return <TransferView />;
  if (path === "/transfer/new") return <TransferForm />;
  notFound();
}
