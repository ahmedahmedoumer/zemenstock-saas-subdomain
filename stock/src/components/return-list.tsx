"use client";

import Link from "next/link";
import { useEffect } from "react";
import { BankPaymentFields, PayslipLink } from "@/components/bank-payment-fields";
import { confirmAction } from "@/components/confirm-dialog";
import { DataTable, RowMenu, ToolbarButton } from "@/components/data-table";
import { StatusPill } from "@/components/trade-list";
import {
  Bank,
  LedgerTransaction,
  PaymentMethod,
  ReturnKind,
  StockReturn,
  addReturnPayment,
  deleteReturn,
  getReturnPayments,
  withPayslip,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { errorText, queryKeys, useBanks, useInvalidate, useReturns } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

export function ReturnList({ kind }: { kind: ReturnKind }) {
  const access = useAccess();
  const { t } = useAppearance();
  const sale = kind === "sale";
  const moduleId = sale ? "sales-return" : "purchase-return";
  const base = sale ? "/sales-return" : "/purchases-return";
  const noun = sale ? t("salesReturn") : t("purchasesReturn");
  const sourceLabel = sale ? t("saleReference") : t("purchaseReference");
  const partyLabel = sale ? t("customer") : t("supplier");
  const returnsQuery = useReturns(kind);
  const banksQuery = useBanks();
  const refresh = useInvalidate(queryKeys.returns(kind), queryKeys.products);
  const rows = (returnsQuery.data ?? []).filter((document) =>
    access.canSeeRecord({ module: moduleId, warehouseId: document.warehouseId, createdById: document.createdById }),
  );
  const banks = banksQuery.data ?? [];
  const loading = returnsQuery.isPending || banksQuery.isPending;
  const [{ actionError, panel }, set] = usePageStore(() => ({
    actionError: null as string | null,
    panel: null as { mode: "show" | "add"; document: StockReturn } | null,
  }));
  const error =
    actionError ??
    errorText(returnsQuery.error, t("couldNotLoadReturns")) ??
    errorText(banksQuery.error, t("couldNotLoadReturns"));

  async function onDelete(document: StockReturn) {
    if (
      !(await confirmAction(`${t("delete")} ${document.reference}? ${t("stockWillBeReversed")}`, {
        title: t("deleteReturnTitle"),
        confirmLabel: t("delete"),
      }))
    )
      return;
    try {
      await deleteReturn(kind, document.id);
      await refresh();
    } catch (cause) {
      set({ actionError: cause instanceof Error ? cause.message : t("couldNotDeleteReturn") });
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <DataTable
        rows={loading ? [] : rows}
        selectable
        getRowId={(document) => document.id}
        searchText={(document) =>
          [document.reference, document.sourceReference, document.partyName, document.warehouseName, document.paymentStatus].join(" ")
        }
        empty={loading ? t("loading") : sale ? t("noSalesReturnsYet") : t("noPurchaseReturnsYet")}
        columns={[
          {
            id: "date",
            header: t("date"),
            sortable: true,
            sortValue: (document) => document.createdAt,
            cell: (document) => document.createdAt.slice(0, 10),
          },
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (document) => document.reference,
            cell: (document) => (
              <Link href={`${base}/${document.id}`} className="font-medium text-[var(--theme)]">
                {document.reference}
              </Link>
            ),
          },
          {
            id: "source",
            header: sourceLabel,
            sortable: true,
            sortValue: (document) => document.sourceReference,
            cell: (document) => (
              <Link href={sale ? `/sales/${document.sourceId}` : `/purchases/${document.sourceId}`} className="text-[#3b82f6]">
                {document.sourceReference}
              </Link>
            ),
          },
          {
            id: "party",
            header: partyLabel,
            sortable: true,
            sortValue: (document) => document.partyName,
            cell: (document) => document.partyName,
          },
          {
            id: "warehouse",
            header: t("warehouse"),
            sortable: true,
            sortValue: (document) => document.warehouseName,
            cell: (document) => document.warehouseName,
          },
          {
            id: "state",
            header: t("status"),
            cell: () => (
              <span className="inline-flex rounded-md border border-[#b7ebc9] px-2.5 py-0.5 text-xs font-medium text-[#3dbe74]">
                {t("returned")}
              </span>
            ),
          },
          {
            id: "total",
            header: t("grandTotal"),
            sortable: true,
            sortValue: (document) => document.grandTotal,
            cell: (document) => document.grandTotal.toFixed(2),
          },
          {
            id: "paid",
            header: t("paid"),
            sortable: true,
            sortValue: (document) => document.paidAmount,
            cell: (document) => document.paidAmount.toFixed(2),
          },
          {
            id: "due",
            header: t("due"),
            sortable: true,
            sortValue: (document) => document.due,
            cell: (document) => document.due.toFixed(2),
          },
          {
            id: "payment",
            header: t("paymentStatus"),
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
                  ...(access.can(moduleId, "view") ? [{ label: t("returnDetail"), href: `${base}/${document.id}` }] : []),
                  ...(access.can(moduleId, "edit") ? [{ label: t("editReturn"), href: `${base}/${document.id}/edit` }] : []),
                  ...(access.can(moduleId, "view") ? [{ label: t("showPayments"), onClick: () => set({ panel: { mode: "show", document } }) }] : []),
                  ...(document.due > 0 && access.can(moduleId, "edit")
                    ? [{ label: t("createPayment"), onClick: () => set({ panel: { mode: "add", document } }) }]
                    : []),
                  { label: t("downloadPdf"), disabled: true },
                  { label: t("sendReturnOnEmail"), disabled: true },
                  ...(access.can(moduleId, "delete")
                    ? [{ label: `${t("delete")} ${noun}`, danger: true, onClick: () => onDelete(document) }]
                    : []),
                ]}
              />
            ),
          },
        ]}
      />
      {panel ? (
        <ReturnPaymentDialog
          kind={kind}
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

function ReturnPaymentDialog({
  kind,
  mode,
  document,
  banks,
  onClose,
  onSaved,
}: {
  kind: ReturnKind;
  mode: "show" | "add";
  document: StockReturn;
  banks: Bank[];
  onClose: () => void;
  onSaved: (document: StockReturn) => void;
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
    getReturnPayments(kind, document.id)
      .then((rows) => {
        if (active) set({ payments: rows });
      })
      .catch((cause: unknown) => {
        if (active) set({ error: cause instanceof Error ? cause.message : t("couldNotLoadPayments") });
      });
    return () => {
      active = false;
    };
  }, [document.id, kind, t, set]);

  async function savePayment() {
    set({ pending: true, error: null });
    try {
      const updated = await addReturnPayment(
        document.kind,
        document.id,
        await withPayslip(method, payslip, {
          amount,
          paymentMethod: method,
          bankId: method === "bank" ? bankId : null,
        }),
      );
      onSaved(updated);
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotAddPayment"), pending: false });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/30 p-4">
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
          {t("total")} {document.grandTotal.toFixed(2)} · {t("paid")} {document.paidAmount.toFixed(2)} · {t("due")}{" "}
          {document.due.toFixed(2)}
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
    </div>
  );
}