"use client";

import Link from "next/link";
import { useEffect } from "react";
import { BankPaymentFields, PayslipLink } from "@/components/bank-payment-fields";
import { confirmAction } from "@/components/confirm-dialog";
import { DataTable, RowMenu, ToolbarButton, ToolbarLink } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import { ImportModal } from "@/components/import-modal";
import { SearchSelect } from "@/components/search-select";
import {
  Bank,
  DEFAULT_PAGE_SIZE,
  ImportResult,
  LedgerTransaction,
  PaymentMethod,
  PaymentStatus,
  Trade,
  addPurchasePayment,
  addSalePayment,
  deletePurchase,
  deleteSale,
  getPurchasePayments,
  getSalePayments,
  importPurchases,
  downloadExport,
  importSales,
  withPayslip,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { errorText, queryKeys, useBanks, useInvalidate, usePeople, usePurchasesPage, useSalesPage, useWarehouses } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";
import { ModalLayer } from "@/components/modal-layer";
import { PageHeading } from "@/components/page-heading";

const emptyFilter = { reference: "", partyId: "", warehouseId: "", status: "" as "" | PaymentStatus };

export function TradeList({
  kind,
  onlyFulfillment,
  heading,
  createHref,
  createLabel,
}: {
  kind: "purchase" | "sale";
  onlyFulfillment?: Trade["fulfillmentStatus"];
  heading?: string;
  createHref?: string;
  createLabel?: string;
}) {
  const access = useAccess();
  const { t } = useAppearance();
  const purchase = kind === "purchase";
  const moduleId = purchase ? "purchases" : "sales";
  const returnModule = purchase ? "purchase-return" : "sales-return";
  const base = purchase ? "purchases" : "sales";
  const noun = purchase ? t("purchases") : t("sales");
  const partyLabel = purchase ? t("supplier") : t("customer");
  const [{ page, search, pageSize, filterOpen, draft, applied, actionError, importOpen, importing, importResult, panel }, set] = usePageStore(() => ({
    page: 0,
    search: "",
    pageSize: DEFAULT_PAGE_SIZE,
    filterOpen: false,
    draft: emptyFilter,
    applied: emptyFilter,
    actionError: null as string | null,
    importOpen: false,
    importing: false,
    importResult: null as ImportResult | null,
    panel: null as { mode: "show" | "add"; document: Trade } | null,
  }));
  const listParams = {
    page: page + 1,
    limit: pageSize,
    search: search || undefined,
    reference: applied.reference || undefined,
    partyId: applied.partyId || undefined,
    warehouseId: applied.warehouseId || undefined,
    status: applied.status || undefined,
    fulfillmentStatus: onlyFulfillment,
  };
  const peopleQuery = usePeople(purchase ? "supplier" : "customer");
  const warehousesQuery = useWarehouses();
  const partyOptions = (peopleQuery.data ?? []).map((person) => ({ value: person.id, label: person.name }));
  const warehouseOptions = (warehousesQuery.data ?? [])
    .filter((warehouse) => access.allowsWarehouse(warehouse.id))
    .map((warehouse) => ({ value: warehouse.id, label: warehouse.name }));
  const salesQuery = useSalesPage(listParams, !purchase);
  const purchasesQuery = usePurchasesPage(listParams, purchase);
  const documentsQuery = purchase ? purchasesQuery : salesQuery;
  const banksQuery = useBanks();
  const refresh = useInvalidate(purchase ? queryKeys.purchases : queryKeys.sales, queryKeys.banks, queryKeys.products);
  const visibleRows = (documentsQuery.data?.items ?? []).filter((document) =>
    access.canSeeRecord({ module: moduleId, warehouseId: document.warehouseId, createdById: document.createdById }),
  );
  const total = documentsQuery.data?.total ?? 0;
  const banks = banksQuery.data ?? [];
  const loading = documentsQuery.isPending || banksQuery.isPending;
  const error = actionError ?? errorText(documentsQuery.error, "Could not load records") ?? errorText(banksQuery.error, "Could not load records");

  function load() {
    set({ actionError: null });
    void refresh();
  }

  async function onDelete(document: Trade) {
    if (!(await confirmAction(`${t("delete")} ${document.reference}?`, { title: t("delete"), confirmLabel: t("delete") }))) return;
    try {
      if (purchase) await deletePurchase(document.id);
      else await deleteSale(document.id);
      await refresh();
    } catch (cause) {
      set({ actionError: cause instanceof Error ? cause.message : t("somethingWrong") });
    }
  }

  const fulfillmentLabel = (status: Trade["fulfillmentStatus"]) => {
    if (status === "delivered" || status === "completed") return t("completed");
    if (status === "received") return t("received");
    if (status === "ordered") return t("ordered");
    return t("pending");
  };

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <FilterDrawer
        open={filterOpen}
        title={purchase ? t("filterPurchases") : t("filterSales")}
        onClose={() => set({ filterOpen: false })}
        onFilter={() => {
          set({ applied: draft, page: 0, filterOpen: false });
        }}
        onReset={() => {
          set({ draft: emptyFilter, applied: emptyFilter, page: 0 });
        }}
      >
        <label className="block text-sm text-zinc-500">
          {t("reference")}
          <input value={draft.reference} onChange={(event) => set({ draft: { ...draft, reference: event.target.value } })} className={drawerFieldClass} />
        </label>
        <SearchSelect
          label={partyLabel}
          value={draft.partyId}
          onChange={(partyId) => set({ draft: { ...draft, partyId } })}
          options={partyOptions}
          placeholder={purchase ? t("chooseSupplier") : t("chooseCustomer")}
          emptyLabel={t("all")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
        <label className="block text-sm text-zinc-500">
          {t("warehouse")}
          <select
            value={draft.warehouseId}
            onChange={(event) => set({ draft: { ...draft, warehouseId: event.target.value } })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            {warehouseOptions.map((warehouse) => (
              <option key={warehouse.value} value={warehouse.value}>
                {warehouse.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("paymentStatus")}
          <select value={draft.status} onChange={(event) => set({ draft: { ...draft, status: event.target.value as "" | PaymentStatus } })} className={drawerFieldClass}>
            <option value="">{t("all")}</option>
            <option value="paid">{t("paid")}</option>
            <option value="partial">{t("partial")}</option>
            <option value="pending">{t("unpaid")}</option>
          </select>
        </label>
      </FilterDrawer>
      {heading ? <PageHeading title={heading} crumb={purchase ? t("purchases") : t("sales")} crumbHref={purchase ? "/purchases" : "/sales"} /> : null}
      <DataTable
        rows={loading ? [] : visibleRows}
        selectable
        getRowId={(document) => document.id}
        searchText={(document) =>
          [document.reference, document.partyName, document.warehouseName, document.paymentStatus].filter(Boolean).join(" ")
        }
        empty={loading ? t("loading") : onlyFulfillment === "pending" ? t("noDraftsYet") : purchase ? t("noPurchasesYet") : t("noSalesYet")}
        serverPagination={{
          page,
          pageSize,
          total,
          onPageChange: (page) => set({ page }),
          onSearch: (search) => set({ search, page: 0 }),
          onPageSizeChange: (size) => {
            set({ pageSize: size, page: 0 });
          },
        }}
        columns={[
          {
            id: "date",
            header: t("date"),
            card: "hide",
            sortable: true,
            sortValue: (document) => document.date || document.createdAt,
            cell: (document) => document.date || document.createdAt.slice(0, 10),
          },
          {
            id: "reference",
            header: t("reference"),
            card: "title",
            sortable: true,
            sortValue: (document) => document.reference,
            cell: (document) => (
              <span className="inline-flex flex-col gap-1">
                {access.can(moduleId, "view") ? (
                  <Link href={`/${base}/${document.id}`} className="font-medium text-[var(--theme)]">
                    {document.reference}
                  </Link>
                ) : (
                  <span>{document.reference}</span>
                )}
                {document.returned ? (
                  <span className="inline-flex w-fit items-center gap-1 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-600">
                    <ReturnFlagIcon />
                    {t("returned")}
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            id: "party",
            header: partyLabel,
            card: "detail",
            sortable: true,
            sortValue: (document) => document.partyName,
            cell: (document) => document.partyName,
          },
          {
            id: "warehouse",
            header: t("warehouse"),
            card: "hide",
            sortable: true,
            sortValue: (document) => document.warehouseName,
            cell: (document) => document.warehouseName,
          },
          {
            id: "state",
            header: t("status"),
            card: "badge",
            sortable: true,
            sortValue: (document) => document.fulfillmentStatus,
            cell: (document) => <OutlinePill>{fulfillmentLabel(document.fulfillmentStatus)}</OutlinePill>,
          },
          {
            id: "total",
            header: t("grandTotal"),
            card: "value",
            sortable: true,
            sortValue: (document) => document.grandTotal,
            cell: (document) => document.grandTotal.toFixed(2),
          },
          {
            id: "paid",
            header: t("paid"),
            card: "hide",
            sortable: true,
            sortValue: (document) => document.paidAmount,
            cell: (document) => document.paidAmount.toFixed(2),
          },
          {
            id: "due",
            header: t("due"),
            card: "hide",
            sortable: true,
            sortValue: (document) => document.due,
            cell: (document) => document.due.toFixed(2),
          },
          {
            id: "payment",
            header: t("paymentStatus"),
            card: "badge",
            sortable: true,
            sortValue: (document) => document.paymentStatus,
            cell: (document) => <StatusPill status={document.paymentStatus} />,
          },
          {
            id: "action",
            header: t("action"),
            cell: (document) => (
              <RowMenu
                items={[
                  ...(access.can(moduleId, "view") ? [{ label: `${noun} ${t("detail")}`, href: `/${base}/${document.id}` }] : []),
                  ...(access.can(moduleId, "edit") ? [{ label: `${t("edit")} ${noun}`, href: `/${base}/${document.id}/edit` }] : []),
                  ...(access.can(returnModule, "create")
                    ? [
                        {
                          label: purchase ? t("purchaseReturnAction") : t("saleReturnAction"),
                          href: `/${base}-return/new?source=${document.id}`,
                        },
                      ]
                    : []),
                  ...(access.can(moduleId, "view") ? [{ label: t("showPayments"), onClick: () => set({ panel: { mode: "show", document } }) }] : []),
                  ...(document.due > 0 && access.can(moduleId, "edit") ? [{ label: t("createPayment"), onClick: () => set({ panel: { mode: "add", document } }) }] : []),
                  { label: t("downloadPdf"), onClick: () => downloadDocument(document, noun, t) },
                  { label: t("sendOnEmail"), onClick: () => sendDocument(document, noun) },
                  ...(access.can(moduleId, "delete") ? [{ label: `${t("delete")} ${noun}`, danger: true, onClick: () => onDelete(document) }] : []),
                ]}
              />
            ),
          },
        ]}
        toolbar={(filtered) => (
          <>
            <ToolbarButton
              tone="blue"
              onClick={() => {
                set({ draft: applied, filterOpen: true });
              }}
            >
              <FilterIcon /> {t("filter")}
            </ToolbarButton>
            <ToolbarButton tone="green" onClick={() => downloadDocumentList(filtered, noun, t)}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel(filtered, purchase, partyLabel, t)}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
            {access.can(moduleId, "create") ? (
              <ToolbarButton
                tone="blueSolid"
                onClick={() => {
                  set({ importResult: null, importOpen: true });
                }}
              >
                {purchase ? t("importPurchases") : t("importSales")}
              </ToolbarButton>
            ) : null}
            {access.can(moduleId, "create") ? (
              <ToolbarLink tone="purpleSolid" href={createHref ?? `/${base}/new`}>
                <PlusIcon /> {createLabel ?? t("create")}
              </ToolbarLink>
            ) : null}
          </>
        )}
      />
      <ImportModal
        open={importOpen}
        title={purchase ? t("importPurchases") : t("importSales")}
        fields={purchase ? purchaseImportFields : saleImportFields}
        sampleName={purchase ? "purchases-sample.csv" : "sales-sample.csv"}
        sampleCsv={purchase ? purchaseSample : saleSample}
        pending={importing}
        result={importResult}
        onClose={() => set({ importOpen: false })}
        onImport={(file) => {
          set({ importing: true, actionError: null });
          (purchase ? importPurchases(file) : importSales(file))
            .then((result) => {
              set({ importResult: result, importing: false });
              load();
            })
            .catch((cause: unknown) => {
              set({ actionError: cause instanceof Error ? cause.message : t("couldNotImport"), importing: false });
            });
        }}
      />
      {panel ? (
        <PaymentDialog
          purchase={purchase}
          mode={panel.mode}
          document={panel.document}
          banks={banks}
          onClose={() => set({ panel: null })}
          onSaved={() => {
            void refresh();
            set({ panel: null });
          }}
        />
      ) : null}
    </div>
  );
}

function PaymentDialog({
  purchase,
  mode,
  document,
  banks,
  onClose,
  onSaved,
}: {
  purchase: boolean;
  mode: "show" | "add";
  document: Trade;
  banks: Bank[];
  onClose: () => void;
  onSaved: (document: Trade) => void;
}) {
  const { t } = useAppearance();
  const [{ payments, method, bankId, amount, payslip, error, pending }, set] = usePageStore(() => ({
    payments: [] as LedgerTransaction[],
    method: "cash" as PaymentMethod,
    bankId: banks[0]?.id ?? "",
    amount: document.due,
    payslip: null as File | null,
    error: null as string | null,
    pending: false,
  }));

  useEffect(() => {
    let active = true;
    (purchase ? getPurchasePayments(document.id) : getSalePayments(document.id))
      .then((rows) => {
        if (active) set({ payments: rows });
      })
      .catch((cause: unknown) => {
        if (active) set({ error: cause instanceof Error ? cause.message : t("couldNotLoadPayments") });
      });
    return () => {
      active = false;
    };
  }, [document.id, purchase, t, set]);

  async function savePayment() {
    set({ pending: true, error: null });
    try {
      const body = await withPayslip(method, payslip, { amount, paymentMethod: method, bankId: method === "bank" ? bankId : null });
      const updated = purchase ? await addPurchasePayment(document.id, body) : await addSalePayment(document.id, body);
      onSaved(updated);
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotAddPayment"), pending: false });
    }
  }

  return (
    <ModalLayer>
      <section className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-lg bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-[#4a4a4a]">
            {mode === "show" ? t("payments") : t("createPayment")} · {document.reference}
          </h2>
          <button type="button" onClick={onClose} className="text-sm text-[#8a8a8a]">
            {t("close")}
          </button>
        </div>
        <p className="mb-3 text-sm text-[#777]">
          {t("total")} {document.grandTotal.toFixed(2)} · {t("paid")} {document.paidAmount.toFixed(2)} · {t("due")} {document.due.toFixed(2)}
        </p>
        {error ? <p className="mb-3 text-sm text-rose-500">{error}</p> : null}
        <DataTable
          rows={payments}
          minWidth={560}
          getRowId={(payment) => payment.id}
          searchText={(payment) => `${payment.method} ${payment.bankName ?? ""} ${payment.amount}`}
          empty={t("noPaymentsYet")}
          columns={[
            {
              id: "date",
              header: t("date"),
              sortable: true,
              sortValue: (payment) => payment.createdAt,
              cell: (payment) => payment.createdAt.slice(0, 10),
            },
            {
              id: "method",
              header: t("method"),
              sortable: true,
              sortValue: (payment) => payment.method,
              cell: (payment) => (payment.method === "bank" ? payment.bankName ?? t("bank") : t("cash")),
            },
            {
              id: "direction",
              header: t("direction"),
              cell: (payment) => (payment.direction === "in" ? t("directionIn") : t("directionOut")),
            },
            {
              id: "amount",
              header: t("amount"),
              sortable: true,
              sortValue: (payment) => payment.amount,
              cell: (payment) => payment.amount.toFixed(2),
            },
            { id: "payslip", header: t("payslip"), cell: (payment) => <PayslipLink url={payment.payslipUrl} /> },
          ]}
        />
        {mode === "add" ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="block text-sm text-[#666]">
              {t("amount")}
              <input
                type="number"
                min="0.01"
                step="0.01"
                max={document.due}
                value={amount}
                onChange={(event) => set({ amount: Number(event.target.value) })}
                className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] px-3"
              />
            </label>
            <label className="block text-sm text-[#666]">
              {t("method")}
              <select
                value={method}
                onChange={(event) => set({ method: event.target.value as PaymentMethod })}
                className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] px-3"
              >
                <option value="cash">{t("cash")}</option>
                <option value="bank">{t("bank")}</option>
              </select>
            </label>
            {method === "bank" ? (
              <div className="sm:col-span-3">
                <BankPaymentFields banks={banks} bankId={bankId} onBankId={(bankId) => set({ bankId })} onFile={(payslip) => set({ payslip })} />
              </div>
            ) : null}
            <div className="sm:col-span-3">
              <ToolbarButton tone="purpleSolid" disabled={pending} onClick={savePayment}>
                {pending ? t("saving") : t("addPayment")}
              </ToolbarButton>
            </div>
          </div>
        ) : null}
      </section>
    </ModalLayer>
  );
}

export function StatusPill({ status }: { status: PaymentStatus }) {
  const { t } = useAppearance();
  const styles = {
    pending: "text-[#e39b2b]",
    partial: "text-[var(--theme)]",
    paid: "text-[#1f9d55]",
  };
  const label = status === "paid" ? t("paid") : status === "partial" ? t("partial") : t("unpaid");
  return <span className={`text-sm font-medium ${styles[status]}`}>{label}</span>;
}

function OutlinePill({ children }: { children: string }) {
  return (
    <span className="inline-flex rounded-md border border-[#b7ebc9] px-2.5 py-0.5 text-xs font-medium text-[#3dbe74]">
      {children}
    </span>
  );
}

type TranslateFn = (key: string) => string;

function downloadDocument(document: Trade, noun: string, t: TranslateFn) {
  void downloadExport({
    format: "pdf",
    title: `${noun} ${document.reference}`,
    filename: `${document.reference}.pdf`,
    headers: [t("product"), t("unit"), t("quantity"), t("price"), t("discount"), t("tax"), t("total")],
    rows: [
      ...document.lines.map((line) => [
        line.productName,
        line.unit || "",
        line.qty.toFixed(2),
        line.unitPrice.toFixed(2),
        (line.discount ?? 0).toFixed(2),
        `${(line.tax ?? 0).toFixed(2)} ${line.taxType === "inclusive" ? t("inclusive") : t("exclusive")}`,
        line.lineTotal.toFixed(2),
      ]),
      ["", "", "", "", document.discount.toFixed(2), "", document.grandTotal.toFixed(2)],
      [t("party"), document.partyName, t("warehouse"), document.warehouseName, t("paid"), document.paidAmount.toFixed(2), document.due.toFixed(2)],
    ],
  }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : t("couldNotDownloadPdf")));
}

function downloadDocumentList(documents: Trade[], noun: string, t: TranslateFn) {
  void downloadExport({
    format: "pdf",
    title: noun,
    filename: `${noun.toLowerCase()}.pdf`,
    headers: [t("date"), t("reference"), t("party"), t("warehouse"), t("total"), t("paid"), t("due"), t("paymentStatus")],
    rows: documents.map((document) => [
      document.date || document.createdAt.slice(0, 10),
      document.reference,
      document.partyName,
      document.warehouseName,
      document.grandTotal.toFixed(2),
      document.paidAmount.toFixed(2),
      document.due.toFixed(2),
      document.paymentStatus,
    ]),
  }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : t("couldNotDownloadPdf")));
}

function downloadExcel(documents: Trade[], purchase: boolean, party: string, t: TranslateFn) {
  void downloadExport({
    format: "excel",
    title: purchase ? t("purchases") : t("sales"),
    filename: `${purchase ? "purchases" : "sales"}.xls`,
    headers: [t("date"), t("reference"), party, t("warehouse"), t("grandTotal"), t("paid"), t("due"), t("paymentStatus")],
    rows: documents.map((document) => [
      document.date || document.createdAt.slice(0, 10),
      document.reference,
      document.partyName,
      document.warehouseName,
      document.grandTotal.toFixed(2),
      document.paidAmount.toFixed(2),
      document.due.toFixed(2),
      document.paymentStatus,
    ]),
  }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : t("couldNotDownloadExcel")));
}

function sendDocument(document: Trade, noun: string) {
  const subject = `${noun} ${document.reference}`;
  const body = `${noun} ${document.reference}\n${document.partyName}\n${document.warehouseName}\nTotal ${document.grandTotal.toFixed(2)}\nPaid ${document.paidAmount.toFixed(2)}\nDue ${document.due.toFixed(2)}`;
  window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const saleImportFields = [
  { name: "customer", required: true, hint: "must already exist" },
  { name: "warehouse", required: true, hint: "must already exist" },
  { name: "product_code", required: true, hint: "must already exist" },
  { name: "qty", required: true },
  { name: "unit_price", required: true },
  { name: "reference", required: false, hint: "must not exist already. Same reference groups lines" },
  { name: "discount", required: false },
  { name: "payment_status", required: false, hint: "pending, partial, or paid" },
  { name: "payment_method", required: false, hint: "cash or bank" },
  { name: "paid_amount", required: false },
];

const purchaseImportFields = saleImportFields.map((field) => (field.name === "customer" ? { ...field, name: "supplier", hint: "must already exist" } : field));

const saleSample =
  "customer,warehouse,product_code,qty,unit_price,reference,discount,payment_status,payment_method,paid_amount\nGeneric Customer,Main Warehouse,SAMPLE-001,1,15,,0,pending,,\n";

const purchaseSample =
  "supplier,warehouse,product_code,qty,unit_price,reference,discount,payment_status,payment_method,paid_amount\nGeneric Supplier,Main Warehouse,SAMPLE-001,1,10,,0,pending,,\n";

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" />
    </svg>
  );
}

function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M7 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5Z" />
      <path d="M14 3.5V9h5" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function ReturnFlagIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 15 3 9l6-6" />
      <path d="M21 21v-7a4 4 0 0 0-4-4H3" />
    </svg>
  );
}
