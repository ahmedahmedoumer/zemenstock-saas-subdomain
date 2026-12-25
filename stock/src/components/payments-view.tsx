"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { BankPaymentFields, PayslipLink } from "@/components/bank-payment-fields";
import { Input } from "@/components/ui/input";
import { DataTable, FileIcon, FilterIcon, ToolbarButton } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import { SearchSelect } from "@/components/search-select";
import {
  Bank,
  Installment,
  LedgerTransaction,
  PaymentMethod,
  Person,
  StockReturn,
  Trade,
  addPurchasePayment,
  addSalePayment,
  money,
  withPayslip,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import {
  errorText,
  queryKeys,
  useBanks,
  useInvalidate,
  usePeople,
  usePurchasePayments,
  usePurchases,
  useReturns,
  useSalePayments,
  useSales,
  useTransactions,
} from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

export function PaymentsView({ kind }: { kind: "purchase" | "sale" }) {
  const access = useAccess();
  const { t } = useAppearance();
  const purchase = kind === "purchase";
  const moduleId = purchase ? "purchases" : "sales";
  const salePaymentsQuery = useSalePayments(!purchase);
  const purchasePaymentsQuery = usePurchasePayments(purchase);
  const salesQuery = useSales();
  const purchasesQuery = usePurchases();
  const saleReturnsQuery = useReturns("sale");
  const purchaseReturnsQuery = useReturns("purchase");
  const transactionsQuery = useTransactions();
  const peopleQuery = usePeople();
  const banksQuery = useBanks();
  const refresh = useInvalidate(
    purchase ? queryKeys.purchasePayments : queryKeys.salePayments,
    queryKeys.sales,
    queryKeys.purchases,
    queryKeys.transactions,
  );
  const rows = ((purchase ? purchasePaymentsQuery.data : salePaymentsQuery.data) ?? []).filter((row) =>
    access.canSeeRecord({ module: moduleId, warehouseId: row.warehouseId, createdById: row.createdById }),
  );
  const sales = (salesQuery.data ?? []).filter((document) =>
    access.canSeeRecord({ module: "sales", warehouseId: document.warehouseId, createdById: document.createdById }),
  );
  const purchases = (purchasesQuery.data ?? []).filter((document) =>
    access.canSeeRecord({ module: "purchases", warehouseId: document.warehouseId, createdById: document.createdById }),
  );
  const saleReturns = (saleReturnsQuery.data ?? []).filter((document) =>
    access.canSeeRecord({ module: "sales-return", warehouseId: document.warehouseId, createdById: document.createdById }),
  );
  const purchaseReturns = (purchaseReturnsQuery.data ?? []).filter((document) =>
    access.canSeeRecord({ module: "purchase-return", warehouseId: document.warehouseId, createdById: document.createdById }),
  );
  const transactions = (transactionsQuery.data ?? []).filter((transaction) =>
    access.canSeeRecord({
      module:
        transaction.source === "sale"
          ? "sales"
          : transaction.source === "purchase"
            ? "purchases"
            : transaction.source === "sale-return"
              ? "sales-return"
              : transaction.source === "purchase-return"
                ? "purchase-return"
                : "expenses",
      warehouseId: transaction.warehouseId,
      createdById: transaction.createdById,
    }),
  );
  const people = peopleQuery.data ?? [];
  const banks = banksQuery.data ?? [];
  const [{ open, actionError }, set] = usePageStore(() => ({
    open: false,
    actionError: null as string | null,
  }));
  const error =
    actionError ??
    errorText(salePaymentsQuery.error, t("couldNotLoadPayments")) ??
    errorText(purchasePaymentsQuery.error, t("couldNotLoadPayments")) ??
    errorText(salesQuery.error, t("couldNotLoadPayments"));
  const documents = (purchase ? purchases : sales).filter((document) => document.due > 0);

  function load() {
    set({ actionError: null });
    void refresh();
  }

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {open ? (
        <PaymentForm
          purchase={purchase}
          documents={documents}
          banks={banks}
          onCancel={() => set({ open: false })}
          onSaved={() => {
            set({ open: false });
            load();
          }}
        />
      ) : null}
      <PaymentReport
        lines={[
          ...paymentLines(sales.map((document) => toCard(document, `/sales/${document.id}`)), transactions, "sale"),
          ...paymentLines(purchases.map((document) => toCard(document, `/purchases/${document.id}`)), transactions, "purchase"),
          ...paymentLines(saleReturns.map((document) => toReturnCard(document, `/sales-return/${document.id}`)), transactions, "sale-return"),
          ...paymentLines(purchaseReturns.map((document) => toReturnCard(document, `/purchases-return/${document.id}`)), transactions, "purchase-return"),
        ]}
        people={people.filter((person) => person.role === "customer" || person.role === "supplier")}
      />
      <DataTable
        title={purchase ? t("purchasePayments") : t("salesPayments")}
        rows={rows}
        getRowId={(payment) => payment.id}
        searchText={(payment) => `${payment.reference} ${payment.partyName} ${payment.method} ${payment.bankName ?? ""}`}
        empty={t("noPaymentsHint")}
        columns={[
          {
            id: "date",
            header: t("date"),
            sortable: true,
            sortValue: (payment) => payment.createdAt,
            cell: (payment) => payment.createdAt.slice(0, 10),
          },
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (payment) => payment.reference,
            cell: (payment) => <span className="font-medium text-[var(--theme)]">{payment.reference}</span>,
          },
          {
            id: "party",
            header: purchase ? t("supplier") : t("customer"),
            sortable: true,
            sortValue: (payment) => payment.partyName,
            cell: (payment) => payment.partyName,
          },
          {
            id: "method",
            header: t("method"),
            sortable: true,
            sortValue: (payment) => payment.method,
            cell: (payment) => (payment.method === "bank" ? payment.bankName ?? t("bank") : t("cash")),
          },
          {
            id: "amount",
            header: t("amount"),
            sortable: true,
            sortValue: (payment) => payment.amount,
            cell: (payment) => money(payment.amount),
          },
          { id: "payslip", header: t("payslip"), cell: (payment) => <PayslipLink url={payment.payslipUrl} /> },
          {
            id: "due",
            header: t("documentDue"),
            sortable: true,
            sortValue: (payment) => payment.documentDue ?? 0,
            cell: (payment) => (payment.documentDue === null ? "—" : money(payment.documentDue)),
          },
          {
            id: "status",
            header: t("documentStatus"),
            sortable: true,
            sortValue: (payment) => payment.documentStatus ?? "",
            cell: (payment) =>
              payment.documentStatus === "paid"
                ? t("paid")
                : payment.documentStatus === "partial"
                  ? t("partial")
                  : payment.documentStatus === "pending"
                    ? t("unpaid")
                    : "—",
          },
        ]}
        toolbar={() =>
          access.can(moduleId, "edit") ? (
            <ToolbarButton tone="purpleSolid" onClick={() => set(({ open: value }) => ({ open: !value }))}>
              {t("create")}
            </ToolbarButton>
          ) : null
        }
      />
      <div className="space-y-4">
        <PaymentDocumentList
          title={t("sales")}
          partyLabel={t("customer")}
          referenceLabel={t("saleReference")}
          documents={sales.map((document) => toCard(document, `/sales/${document.id}`))}
          payments={transactions.filter((payment) => payment.source === "sale")}
          people={people.filter((person) => person.role === "customer")}
        />
        <PaymentDocumentList
          title={t("purchases")}
          partyLabel={t("supplier")}
          referenceLabel={t("purchaseReference")}
          documents={purchases.map((document) => toCard(document, `/purchases/${document.id}`))}
          payments={transactions.filter((payment) => payment.source === "purchase")}
          people={people.filter((person) => person.role === "supplier")}
        />
        <PaymentDocumentList
          title={t("salesReturns")}
          partyLabel={t("customer")}
          referenceLabel={t("saleReference")}
          documents={saleReturns.map((document) => toReturnCard(document, `/sales-return/${document.id}`))}
          payments={transactions.filter((payment) => payment.source === "sale-return")}
          people={people.filter((person) => person.role === "customer")}
        />
        <PaymentDocumentList
          title={t("purchaseReturns")}
          partyLabel={t("supplier")}
          referenceLabel={t("purchaseReference")}
          documents={purchaseReturns.map((document) => toReturnCard(document, `/purchases-return/${document.id}`))}
          payments={transactions.filter((payment) => payment.source === "purchase-return")}
          people={people.filter((person) => person.role === "supplier")}
        />
      </div>
    </div>
  );
}

function PaymentForm({
  purchase,
  documents,
  banks,
  onCancel,
  onSaved,
}: {
  purchase: boolean;
  documents: Trade[];
  banks: Bank[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { t } = useAppearance();
  const [{ documentId }, set] = usePageStore(() => ({
    documentId: documents[0]?.id ?? "",
  }));
  const selected = documents.find((document) => document.id === documentId);
  const [{ amount, method, bankId, payslip, error, pending }, setPayment] = usePageStore(() => ({
    amount: selected?.due ?? 0,
    method: "cash" as PaymentMethod,
    bankId: banks[0]?.id ?? "",
    payslip: null as File | null,
    error: null as string | null,
    pending: false,
  }));

  useEffect(() => {
    if (documents.some((document) => document.id === documentId)) return;
    set({ documentId: documents[0]?.id ?? "" });
  }, [documents, documentId, set]);

  useEffect(() => {
    if (selected) setPayment({ amount: selected.due });
  }, [documentId, selected, setPayment]);

  async function save() {
    if (!selected) {
      setPayment({ error: t("chooseDocumentWithDue") });
      return;
    }
    setPayment({ pending: true, error: null });
    try {
      const body = await withPayslip(method, payslip, { amount, paymentMethod: method, bankId: method === "bank" ? bankId : null });
      if (purchase) await addPurchasePayment(selected.id, body);
      else await addSalePayment(selected.id, body);
      onSaved();
    } catch (cause) {
      setPayment({ error: cause instanceof Error ? cause.message : t("couldNotSavePayment"), pending: false });
    }
  }

  return (
    <section className="rounded-2xl border border-[#eef0f6] bg-white p-6">
      <h2 className="mb-4 text-lg font-semibold text-zinc-800">{t("addPayment")}</h2>
      {error ? <p className="mb-3 text-sm text-rose-500">{error}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-zinc-500">
          {purchase ? t("purchases") : t("sales")}
          <select
            value={documentId}
            onChange={(event) => set({ documentId: event.target.value })}
            className="mt-1 h-10 w-full rounded-xl border border-zinc-200 px-3 text-zinc-800"
          >
            {documents.length === 0 ? <option value="">{t("nothingIsDue")}</option> : null}
            {documents.map((document) => (
              <option key={document.id} value={document.id}>
                {document.reference} · {document.partyName} · due {document.due.toFixed(2)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("amount")}
          <input
            type="number"
            min="0.01"
            step="0.01"
            max={selected?.due}
            value={amount}
            onChange={(event) => setPayment({ amount: Number(event.target.value) })}
            className="mt-1 h-10 w-full rounded-xl border border-zinc-200 px-3"
          />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("method")}
          <select value={method} onChange={(event) => setPayment({ method: event.target.value as PaymentMethod })} className="mt-1 h-10 w-full rounded-xl border border-zinc-200 px-3">
            <option value="cash">{t("cash")}</option>
            <option value="bank">{t("bank")}</option>
          </select>
        </label>
        {method === "bank" ? (
          <div className="sm:col-span-2">
            <BankPaymentFields banks={banks} bankId={bankId} onBankId={(bankId) => setPayment({ bankId })} onFile={(payslip) => setPayment({ payslip })} />
          </div>
        ) : null}
      </div>
      <div className="mt-4 flex gap-2">
        <ToolbarButton tone="purpleSolid" disabled={pending} onClick={save}>
          {pending ? t("saving") : t("savePayment")}
        </ToolbarButton>
        <button type="button" onClick={onCancel} className="text-sm text-zinc-500">
          {t("cancel")}
        </button>
      </div>
    </section>
  );
}

type CardDoc = {
  id: string;
  href: string;
  reference: string;
  matchReference: string;
  partyId: string;
  partyName: string;
  paidAmount: number;
  grandTotal: number;
  paymentMethod: PaymentMethod | null;
  createdAt: string;
};

type PaymentLine = {
  id: string;
  source: LedgerTransaction["source"];
  documentReference: string;
  matchReference: string;
  href: string;
  partyId: string;
  partyName: string;
  documentTotal: number;
  documentPaid: number;
  date: string;
  paymentReference: string;
  method: PaymentMethod;
  bankName: string | null;
  amount: number;
  payslipUrl: string | null;
};

type ReportFilter = ListFilter & { source: "" | "sale" | "purchase" | "sale-return" | "purchase-return" };

type ListFilter = {
  partyId: string;
  method: "" | PaymentMethod;
  reference: string;
  paymentReference: string;
};

const emptyListFilter: ListFilter = { partyId: "", method: "", reference: "", paymentReference: "" };

function toCard(document: Trade, href: string): CardDoc {
  return {
    id: document.id,
    href,
    reference: document.reference,
    matchReference: document.reference,
    partyId: document.partyId,
    partyName: document.partyName,
    paidAmount: document.paidAmount,
    grandTotal: document.grandTotal,
    paymentMethod: document.paymentMethod,
    createdAt: document.createdAt,
  };
}

function toReturnCard(document: StockReturn, href: string): CardDoc {
  return {
    id: document.id,
    href,
    reference: document.reference,
    matchReference: document.sourceReference,
    partyId: document.partyId,
    partyName: document.partyName,
    paidAmount: document.paidAmount,
    grandTotal: document.grandTotal,
    paymentMethod: document.paymentMethod,
    createdAt: document.createdAt,
  };
}

function PaymentDocumentList({
  title,
  partyLabel,
  referenceLabel,
  documents,
  payments,
  people,
}: {
  title: string;
  partyLabel: string;
  referenceLabel: string;
  documents: CardDoc[];
  payments: LedgerTransaction[];
  people: Person[];
}) {
  const { t } = useAppearance();
  const [{ query, filterOpen, draft, applied }, set] = usePageStore(() => ({
    query: "",
    filterOpen: false,
    draft: emptyListFilter,
    applied: emptyListFilter,
  }));

  const partyOptions = useMemo(() => {
    const names = new Map<string, string>();
    for (const person of people) names.set(person.id, person.name);
    for (const document of documents) names.set(document.partyId, document.partyName);
    return [...names.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name));
  }, [documents, people]);

  const referenceOptions = useMemo(() => {
    const scoped = documents.filter((document) => !draft.partyId || document.partyId === draft.partyId);
    return [...new Set(scoped.map((document) => document.matchReference))].sort((left, right) => left.localeCompare(right));
  }, [documents, draft.partyId]);

  const groups = [...documents]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .flatMap((document) => {
      const matched = matchingPayments(document, payments, applied, query);
      return matched === null ? [] : [{ document, payments: matched }];
    });

  function exportRows(items: { document: CardDoc; payments: LedgerTransaction[] }[]) {
    return items.flatMap((group) =>
      group.payments.length === 0
        ? [[group.document.reference, group.document.matchReference, group.document.partyName, group.document.grandTotal.toFixed(2), group.document.paidAmount.toFixed(2), "", "", "", ""]]
        : group.payments.map((payment) => [
            group.document.reference,
            group.document.matchReference,
            group.document.partyName,
            group.document.grandTotal.toFixed(2),
            group.document.paidAmount.toFixed(2),
            payment.createdAt.slice(0, 10),
            payment.reference,
            payment.method === "bank" ? payment.bankName ?? t("bank") : t("cash"),
            payment.amount.toFixed(2),
          ]),
    );
  }

  const headers = [
    t("reference"),
    referenceLabel,
    partyLabel,
    t("total"),
    t("paid"),
    t("paymentDate"),
    t("paymentReference"),
    t("paymentChoice"),
    t("amount"),
  ];

  return (
    <section className="rounded-lg border border-[#ececec] bg-white">
      <div className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 sm:py-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-zinc-800 sm:text-lg">{title}</h2>
          <label className="relative mt-2 block w-full max-w-md">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#b5b5b5]">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="11" cy="11" r="6" />
                <path d="M16 16l4 4" />
              </svg>
            </span>
            <Input
              value={query}
              onChange={(event) => set({ query: event.target.value })}
              placeholder={t("searchTopic").replace("{topic}", title.toLowerCase())}
              className="h-10 w-full pl-9 text-sm"
            />
          </label>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
          <ToolbarButton
            tone="blue"
            onClick={() => {
              set({ draft: applied, filterOpen: true });
            }}
          >
            <FilterIcon /> {t("filter")}
          </ToolbarButton>
          <ToolbarButton tone="green" onClick={() => printTable(title, headers, exportRows(groups))}>
            <FileIcon /> {t("pdf")}
          </ToolbarButton>
          <ToolbarButton tone="red" onClick={() => downloadExcel(`${title.toLowerCase().replaceAll(" ", "-")}.xls`, headers, exportRows(groups))}>
            <FileIcon /> {t("excel")}
          </ToolbarButton>
        </div>
      </div>
      <FilterDrawer
        open={filterOpen}
        title={t("filterTopic").replace("{topic}", title.toLowerCase())}
        onClose={() => set({ filterOpen: false })}
        onFilter={() => {
          set({ applied: draft, filterOpen: false });
        }}
        onReset={() => {
          set({ draft: emptyListFilter, applied: emptyListFilter });
        }}
      >
        <SearchSelect
          label={partyLabel}
          value={draft.partyId}
          onChange={(partyId) => {
            const allowed = new Set(
              documents.filter((document) => !partyId || document.partyId === partyId).map((document) => document.matchReference),
            );
            set({ draft: {
              ...draft,
              partyId,
              reference: allowed.has(draft.reference) ? draft.reference : "",
            } });
          }}
          options={partyOptions.map((person) => ({ value: person.id, label: person.name }))}
          placeholder={partyLabel}
          emptyLabel={t("all")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
        <label className="block text-sm text-zinc-500">
          {t("paymentChoice")}
          <select
            value={draft.method}
            onChange={(event) => set({ draft: { ...draft, method: event.target.value as "" | PaymentMethod } })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            <option value="cash">{t("cash")}</option>
            <option value="bank">{t("bank")}</option>
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {referenceLabel}
          <select
            value={draft.reference}
            onChange={(event) => set({ draft: { ...draft, reference: event.target.value } })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            {referenceOptions.map((reference) => (
              <option key={reference} value={reference}>
                {reference}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("paymentReference")}
          <input
            value={draft.paymentReference}
            onChange={(event) => set({ draft: { ...draft, paymentReference: event.target.value } })}
            className={drawerFieldClass}
          />
        </label>
      </FilterDrawer>
      {groups.length === 0 ? (
        <p className="px-4 pb-6 text-sm text-[#b0b0b0]">{t("noMatchingRecords")}</p>
      ) : (
        <div className="space-y-3 px-4 pb-4">
          {groups.map((group) => (
            <article key={group.document.id} className="rounded-xl border border-[#eef0f6] bg-[#fbfbfe] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-zinc-400">{t("reference")}</p>
                  <Link href={group.document.href} className="font-medium text-[var(--theme)]">
                    {group.document.reference}
                  </Link>
                  {group.document.matchReference !== group.document.reference ? (
                    <p className="mt-1 text-sm text-zinc-600">
                      <span className="text-xs text-zinc-400">{referenceLabel} </span>
                      {group.document.matchReference}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs text-zinc-400">{partyLabel}</p>
                  <p className="text-sm text-zinc-700">{group.document.partyName}</p>
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                  <div>
                    <p className="text-xs text-zinc-400">{t("paid")}</p>
                    <p className="font-semibold text-[var(--theme)]">{money(group.document.paidAmount)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-400">{t("total")}</p>
                    <p className="font-semibold text-zinc-800">{money(group.document.grandTotal)}</p>
                  </div>
                </div>
              </div>
              {group.payments.length === 0 ? (
                <p className="mt-3 text-sm text-[#b0b0b0]">{t("noPaymentsRecorded")}</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-sm text-[#666]">
                    <thead>
                      <tr className="border-y border-[#efefef] text-xs text-[#9a9a9a]">
                        <th className="px-2 py-2 font-medium">{t("date")}</th>
                        <th className="px-2 py-2 font-medium">{t("paymentReference")}</th>
                        <th className="px-2 py-2 font-medium">{t("paymentChoice")}</th>
                        <th className="px-2 py-2 font-medium">{t("amount")}</th>
                        <th className="px-2 py-2 font-medium">{t("payslip")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.payments.map((payment) => (
                        <tr key={payment.id} className="border-b border-[#f2f2f2] last:border-b-0">
                          <td className="px-2 py-2">{payment.createdAt.slice(0, 10)}</td>
                          <td className="px-2 py-2">{payment.reference}</td>
                          <td className="px-2 py-2">{payment.method === "bank" ? payment.bankName ?? t("bank") : t("cash")}</td>
                          <td className="px-2 py-2">{money(payment.amount)}</td>
                          <td className="px-2 py-2">
                            <PayslipLink url={payment.payslipUrl} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function matchingPayments(document: CardDoc, payments: LedgerTransaction[], applied: ListFilter, query: string) {
  const needle = query.trim().toLowerCase();
  const documentHit =
    !needle || [document.reference, document.matchReference, document.partyName].join(" ").toLowerCase().includes(needle);
  if (applied.partyId && document.partyId !== applied.partyId) return null;
  if (applied.reference && document.matchReference !== applied.reference) return null;
  const rows = payments
    .filter((payment) => payment.sourceId === document.id)
    .filter((payment) => {
      if (applied.method && payment.method !== applied.method) return false;
      const paymentReference = applied.paymentReference.trim().toLowerCase();
      if (paymentReference && !payment.reference.toLowerCase().includes(paymentReference)) return false;
      if (needle && !documentHit) {
        const haystack = [payment.reference, payment.method, payment.bankName ?? "", payment.amount.toFixed(2)].join(" ").toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    })
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const paymentFilter = Boolean(applied.method || applied.paymentReference.trim() || (needle && !documentHit));
  if (paymentFilter && rows.length === 0) return null;
  return rows;
}

const emptyReportFilter: ReportFilter = { ...emptyListFilter, source: "" };

function sourceLabel(t: (key: string) => string, source: PaymentLine["source"]) {
  if (source === "sale") return t("sales");
  if (source === "purchase") return t("purchases");
  if (source === "sale-return") return t("salesReturn");
  if (source === "purchase-return") return t("purchasesReturn");
  return t("expenseType");
}

function PaymentReport({ lines, people }: { lines: PaymentLine[]; people: Person[] }) {
  const { t } = useAppearance();
  const [{ filterOpen, draft, applied }, set] = usePageStore(() => ({
    filterOpen: false,
    draft: emptyReportFilter,
    applied: emptyReportFilter,
  }));
  const ordered = useMemo(() => [...lines].sort((left, right) => right.date.localeCompare(left.date)), [lines]);
  const partyOptions = useMemo(() => {
    const names = new Map<string, string>();
    for (const person of people) names.set(person.id, person.name);
    for (const line of ordered) if (line.partyId) names.set(line.partyId, line.partyName);
    return [...names.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name));
  }, [ordered, people]);
  const referenceOptions = useMemo(() => {
    const scoped = ordered.filter((line) => !draft.partyId || line.partyId === draft.partyId);
    return [...new Set(scoped.map((line) => line.matchReference))].sort((left, right) => left.localeCompare(right));
  }, [ordered, draft.partyId]);
  const filtered = ordered.filter((line) => {
    if (applied.source && line.source !== applied.source) return false;
    if (applied.partyId && line.partyId !== applied.partyId) return false;
    if (applied.method && line.method !== applied.method) return false;
    if (applied.reference && line.matchReference !== applied.reference && line.documentReference !== applied.reference) return false;
    const paymentReference = applied.paymentReference.trim().toLowerCase();
    if (paymentReference && !line.paymentReference.toLowerCase().includes(paymentReference)) return false;
    return true;
  });
  const headers = [
    t("date"),
    t("type"),
    t("reference"),
    t("saleOrPurchaseRef"),
    t("customerOrSupplier"),
    t("total"),
    t("paid"),
    t("paymentReference"),
    t("paymentChoice"),
    t("amount"),
  ];

  function exportRows(items: PaymentLine[]) {
    return items.map((line) => [
      line.date.slice(0, 10),
      sourceLabel(t, line.source),
      line.documentReference,
      line.matchReference,
      line.partyName,
      line.documentTotal.toFixed(2),
      line.documentPaid.toFixed(2),
      line.paymentReference,
      line.method === "bank" ? line.bankName ?? t("bank") : t("cash"),
      line.amount.toFixed(2),
    ]);
  }

  return (
    <section className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(["sale", "purchase", "sale-return", "purchase-return"] as const).map((source) => {
          const amount = ordered.filter((line) => line.source === source).reduce((sum, line) => sum + line.amount, 0);
          const count = ordered.filter((line) => line.source === source).length;
          return (
            <article key={source} className="rounded-2xl border border-[#eef0f6] bg-white px-5 py-4">
              <p className="text-sm text-zinc-400">
                {sourceLabel(t, source)} {t("paymentsWord")}
              </p>
              <p className="text-lg font-semibold text-[var(--theme)]">{money(amount)}</p>
              <p className="text-xs text-zinc-400">{t("recordCount").replace("{count}", String(count))}</p>
            </article>
          );
        })}
      </div>
      <FilterDrawer
        open={filterOpen}
        title={t("filterPaymentReport")}
        onClose={() => set({ filterOpen: false })}
        onFilter={() => {
          set({ applied: draft, filterOpen: false });
        }}
        onReset={() => {
          set({ draft: emptyReportFilter, applied: emptyReportFilter });
        }}
      >
        <label className="block text-sm text-zinc-500">
          {t("type")}
          <select
            value={draft.source}
            onChange={(event) => set({ draft: { ...draft, source: event.target.value as ReportFilter["source"] } })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            <option value="sale">{t("sales")}</option>
            <option value="purchase">{t("purchases")}</option>
            <option value="sale-return">{t("salesReturn")}</option>
            <option value="purchase-return">{t("purchasesReturn")}</option>
          </select>
        </label>
        <SearchSelect
          label={t("customerOrSupplier")}
          value={draft.partyId}
          onChange={(partyId) => {
            const allowed = new Set(ordered.filter((line) => !partyId || line.partyId === partyId).map((line) => line.matchReference));
            set({ draft: { ...draft, partyId, reference: allowed.has(draft.reference) ? draft.reference : "" } });
          }}
          options={partyOptions.map((person) => ({ value: person.id, label: person.name }))}
          placeholder={t("customerOrSupplier")}
          emptyLabel={t("all")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
        <label className="block text-sm text-zinc-500">
          {t("paymentChoice")}
          <select
            value={draft.method}
            onChange={(event) => set({ draft: { ...draft, method: event.target.value as "" | PaymentMethod } })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            <option value="cash">{t("cash")}</option>
            <option value="bank">{t("bank")}</option>
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("saleOrPurchaseRef")}
          <select value={draft.reference} onChange={(event) => set({ draft: { ...draft, reference: event.target.value } })} className={drawerFieldClass}>
            <option value="">{t("all")}</option>
            {referenceOptions.map((reference) => (
              <option key={reference} value={reference}>
                {reference}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("paymentReference")}
          <input
            value={draft.paymentReference}
            onChange={(event) => set({ draft: { ...draft, paymentReference: event.target.value } })}
            className={drawerFieldClass}
          />
        </label>
      </FilterDrawer>
      <DataTable
        title={t("paymentReport")}
        rows={filtered}
        minWidth={980}
        getRowId={(line) => line.id}
        searchText={(line) =>
          [sourceLabel(t, line.source), line.documentReference, line.matchReference, line.partyName, line.paymentReference, line.method, line.bankName ?? ""].join(
            " ",
          )
        }
        searchPlaceholder={t("searchAllPaymentRecords")}
        empty={t("noPaymentRecordsYet")}
        columns={[
          { id: "date", header: t("date"), sortable: true, sortValue: (line) => line.date, cell: (line) => line.date.slice(0, 10) },
          {
            id: "type",
            header: t("type"),
            sortable: true,
            sortValue: (line) => sourceLabel(t, line.source),
            cell: (line) => sourceLabel(t, line.source),
          },
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (line) => line.documentReference,
            cell: (line) => (
              <Link href={line.href} className="font-medium text-[var(--theme)]">
                {line.documentReference}
              </Link>
            ),
          },
          {
            id: "sourceRef",
            header: t("saleOrPurchaseRef"),
            sortable: true,
            sortValue: (line) => line.matchReference,
            cell: (line) => line.matchReference,
          },
          { id: "party", header: t("customerOrSupplier"), sortable: true, sortValue: (line) => line.partyName, cell: (line) => line.partyName },
          { id: "total", header: t("total"), sortable: true, sortValue: (line) => line.documentTotal, cell: (line) => money(line.documentTotal) },
          { id: "paid", header: t("paid"), sortable: true, sortValue: (line) => line.documentPaid, cell: (line) => money(line.documentPaid) },
          {
            id: "paymentRef",
            header: t("paymentReference"),
            sortable: true,
            sortValue: (line) => line.paymentReference,
            cell: (line) => line.paymentReference,
          },
          {
            id: "choice",
            header: t("paymentChoice"),
            sortable: true,
            sortValue: (line) => line.method,
            cell: (line) => (line.method === "bank" ? line.bankName ?? t("bank") : t("cash")),
          },
          { id: "amount", header: t("amount"), sortable: true, sortValue: (line) => line.amount, cell: (line) => money(line.amount) },
          { id: "payslip", header: t("payslip"), cell: (line) => <PayslipLink url={line.payslipUrl} /> },
        ]}
        toolbar={(visible) => (
          <>
            <span className="text-sm text-zinc-500">
              {visible.length} records · {money(visible.reduce((sum, line) => sum + line.amount, 0))}
            </span>
            <ToolbarButton
              tone="blue"
              onClick={() => {
                set({ draft: applied, filterOpen: true });
              }}
            >
              <FilterIcon /> {t("filter")}
            </ToolbarButton>
            <ToolbarButton tone="green" onClick={() => printTable(t("paymentReport"), headers, exportRows(visible))}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel("payment-report.xls", headers, exportRows(visible))}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
    </section>
  );
}

function paymentLines(documents: CardDoc[], payments: LedgerTransaction[], source: PaymentLine["source"]): PaymentLine[] {
  const byId = new Map(documents.map((document) => [document.id, document]));
  return payments
    .filter((payment) => payment.source === source)
    .map((payment) => {
      const document = byId.get(payment.sourceId);
      return {
        id: payment.id,
        source,
        documentReference: document?.reference ?? payment.reference,
        matchReference: document?.matchReference ?? payment.reference,
        href: document?.href ?? "#",
        partyId: document?.partyId ?? "",
        partyName: document?.partyName ?? payment.partyName,
        documentTotal: document?.grandTotal ?? payment.amount,
        documentPaid: document?.paidAmount ?? payment.amount,
        date: payment.createdAt,
        paymentReference: payment.reference,
        method: payment.method,
        bankName: payment.bankName,
        amount: payment.amount,
        payslipUrl: payment.payslipUrl,
      };
    });
}
