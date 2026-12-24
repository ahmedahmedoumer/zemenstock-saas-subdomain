"use client";

import { useEffect, useMemo, useState } from "react";
import { DataTable, FileIcon, FilterIcon, ToolbarButton } from "@/components/data-table";
import { DateRange } from "@/components/date-range";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import { SearchSelect } from "@/components/search-select";
import {
  LedgerTransaction,
  PaymentMethod,
  Person,
  StockReturn,
  Trade,
  getPeople,
  getPurchases,
  getReturns,
  getSales,
  getTransactions,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";

export const paymentReports = [
  { id: "pay-purchase", labelKey: "purchasePayments", source: "purchase", documentKey: "purchaseDoc", partyKey: "supplier" },
  { id: "pay-sale", labelKey: "salesPayments", source: "sale", documentKey: "saleDoc", partyKey: "customer" },
  { id: "pay-sale-return", labelKey: "salesReturns", source: "sale-return", documentKey: "saleReturnDoc", partyKey: "customer" },
  { id: "pay-purchase-return", labelKey: "purchaseReturns", source: "purchase-return", documentKey: "purchaseReturnDoc", partyKey: "supplier" },
] as const;

export type PaymentReportId = (typeof paymentReports)[number]["id"];

type PaymentRow = {
  id: string;
  reference: string;
  documentReference: string;
  partyId: string;
  party: string;
  method: PaymentMethod;
  paidBy: string;
  amount: number;
  createdAt: string;
};

type PaymentFilter = {
  partyId: string;
  method: "" | PaymentMethod;
  documentReference: string;
  paymentReference: string;
};

const emptyFilter: PaymentFilter = { partyId: "", method: "", documentReference: "", paymentReference: "" };

function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function localDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return isoDate(date);
}

export function PaymentReport({ reportId }: { reportId: PaymentReportId }) {
  const { t } = useAppearance();
  const access = useAccess();
  const report = paymentReports.find((item) => item.id === reportId) ?? paymentReports[0];
  const documentLabel = t(report.documentKey);
  const partyLabel = t(report.partyKey);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [sales, setSales] = useState<Trade[]>([]);
  const [purchases, setPurchases] = useState<Trade[]>([]);
  const [saleReturns, setSaleReturns] = useState<StockReturn[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<StockReturn[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [from, setFrom] = useState("1970-01-01");
  const [to, setTo] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(emptyFilter);
  const [applied, setApplied] = useState(emptyFilter);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTo(isoDate(new Date()));
    Promise.all([getTransactions(), getSales(), getPurchases(), getReturns("sale"), getReturns("purchase"), getPeople()])
      .then(([paymentRows, saleRows, purchaseRows, saleReturnRows, purchaseReturnRows, personRows]) => {
        setTransactions(paymentRows);
        setSales(saleRows);
        setPurchases(purchaseRows);
        setSaleReturns(saleReturnRows);
        setPurchaseReturns(purchaseReturnRows);
        setPeople(personRows);
        setError(null);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : t("couldNotLoadPayments")))
      .finally(() => setLoading(false));
  }, []);

  const documents = useMemo(() => {
    const moduleId =
      report.source === "sale" ? "sales" : report.source === "purchase" ? "purchases" : report.source === "sale-return" ? "sales-return" : "purchase-return";
    const source =
      report.source === "sale"
        ? sales
        : report.source === "purchase"
          ? purchases
          : report.source === "sale-return"
            ? saleReturns
            : purchaseReturns;
    return new Map(
      source
        .filter((document) => access.canSeeRecord({ module: moduleId, warehouseId: document.warehouseId, createdById: document.createdById }))
        .map((document) => [document.id, document]),
    );
  }, [access, purchases, purchaseReturns, report.source, saleReturns, sales]);

  const rows = useMemo(() => {
    if (from > to) return [];
    return transactions
      .filter((payment) => payment.source === report.source)
      .filter((payment) => {
        const day = localDay(payment.createdAt);
        return day >= from && day <= to;
      })
      .filter((payment) => documents.has(payment.sourceId))
      .map((payment) => {
        const document = documents.get(payment.sourceId);
        return {
          id: payment.id,
          reference: payment.reference,
          documentReference: document?.reference ?? payment.reference,
          partyId: document?.partyId ?? "",
          party: document?.partyName ?? payment.partyName,
          method: payment.method,
          paidBy: payment.method === "bank" ? payment.bankName ?? t("bank") : t("cash"),
          amount: payment.amount,
          createdAt: payment.createdAt,
        } satisfies PaymentRow;
      })
      .filter((row) => {
        if (applied.partyId && row.partyId !== applied.partyId) return false;
        if (applied.method && row.method !== applied.method) return false;
        if (applied.documentReference && row.documentReference !== applied.documentReference) return false;
        const paymentReference = applied.paymentReference.trim().toLowerCase();
        if (paymentReference && !row.reference.toLowerCase().includes(paymentReference)) return false;
        return true;
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }, [applied, documents, from, report.source, t, to, transactions]);

  const partyOptions = useMemo(() => {
    const role = report.partyKey === "customer" ? "customer" : "supplier";
    const names = new Map<string, string>();
    for (const person of people) {
      if (person.role === role) names.set(person.id, person.name);
    }
    for (const document of documents.values()) names.set(document.partyId, document.partyName);
    return [...names.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name));
  }, [documents, people, report.partyKey]);

  const referenceOptions = useMemo(() => {
    const scoped = transactions
      .filter((payment) => payment.source === report.source)
      .map((payment) => documents.get(payment.sourceId))
      .filter((document): document is Trade | StockReturn => Boolean(document))
      .filter((document) => !draft.partyId || document.partyId === draft.partyId);
    return [...new Set(scoped.map((document) => document.reference))].sort((left, right) => left.localeCompare(right));
  }, [documents, draft.partyId, report.source, transactions]);

  const headers = [t("reference"), documentLabel, partyLabel, t("paidBy"), t("amount")];
  const title = t(report.labelKey);

  function exportRows(items: PaymentRow[]) {
    const body = items.map((row) => [row.reference, row.documentReference, row.party, row.paidBy, row.amount.toFixed(2)]);
    const total = items.reduce((sum, row) => sum + row.amount, 0);
    body.push(["", "", "", t("total"), total.toFixed(2)]);
    return body;
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <div className="mx-auto w-full max-w-lg">
        <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
      </div>
      <FilterDrawer
        open={filterOpen}
        title={t("filterPaymentReport")}
        onClose={() => setFilterOpen(false)}
        onFilter={() => {
          setApplied(draft);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraft(emptyFilter);
          setApplied(emptyFilter);
        }}
      >
        <SearchSelect
          label={partyLabel}
          value={draft.partyId}
          onChange={(partyId) => setDraft({ ...draft, partyId, documentReference: "" })}
          options={partyOptions.map((person) => ({ value: person.id, label: person.name }))}
          placeholder={partyLabel}
          emptyLabel={t("all")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
        <label className="block text-sm text-zinc-500">
          {t("paidBy")}
          <select
            value={draft.method}
            onChange={(event) => setDraft({ ...draft, method: event.target.value as "" | PaymentMethod })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            <option value="cash">{t("cash")}</option>
            <option value="bank">{t("bank")}</option>
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {documentLabel} {t("referenceSuffix")}
          <select
            value={draft.documentReference}
            onChange={(event) => setDraft({ ...draft, documentReference: event.target.value })}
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
            onChange={(event) => setDraft({ ...draft, paymentReference: event.target.value })}
            className={drawerFieldClass}
          />
        </label>
      </FilterDrawer>
      <DataTable
        rows={loading ? [] : rows}
        minWidth={720}
        getRowId={(row) => row.id}
        searchText={(row) => [row.reference, row.documentReference, row.party, row.paidBy, row.amount.toFixed(2)].join(" ")}
        searchPlaceholder={t("search")}
        empty={loading ? t("loading") : from > to ? t("dateRangeFromInvalid") : t("noPaymentsInDateRange")}
        total={(items) => items.reduce((sum, row) => sum + row.amount, 0).toFixed(2)}
        columns={[
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (row) => row.reference,
            cell: (row) => <span className="font-medium text-[var(--theme)]">{row.reference}</span>,
          },
          {
            id: "document",
            header: documentLabel,
            sortable: true,
            sortValue: (row) => row.documentReference,
            cell: (row) => row.documentReference,
          },
          {
            id: "party",
            header: partyLabel,
            sortable: true,
            sortValue: (row) => row.party,
            cell: (row) => row.party,
          },
          {
            id: "paidBy",
            header: t("paidBy"),
            sortable: true,
            sortValue: (row) => row.paidBy,
            cell: (row) => row.paidBy,
          },
          {
            id: "amount",
            header: t("amount"),
            sortable: true,
            sortValue: (row) => row.amount,
            cell: (row) => <span className="block text-right">{row.amount.toFixed(2)}</span>,
          },
        ]}
        toolbar={(visible) => (
          <>
            <ToolbarButton
              tone="blue"
              onClick={() => {
                setDraft(applied);
                setFilterOpen(true);
              }}
            >
              <FilterIcon /> {t("filter")}
            </ToolbarButton>
            <ToolbarButton tone="green" onClick={() => printTable(title, headers, exportRows(visible))}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel(`${report.id}.xls`, headers, exportRows(visible))}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
    </div>
  );
}
