"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { PayslipLink } from "@/components/bank-payment-fields";
import { DataTable, FileIcon, ToolbarButton } from "@/components/data-table";
import { ExportColumnsDrawer } from "@/components/export-columns-drawer";
import { money } from "@/lib/api";
import {
  accountExportColumns,
  accountExportHeaders,
  accountExportRows,
  sourceLabel,
  transactionsForAccount,
  type AccountExportColumn,
} from "@/lib/account-export";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { errorText, useBanks, useTransactions } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

const defaultColumns = accountExportColumns.filter((column) => column !== "payslip");

export default function BankDetailPage({ accountId }: { accountId?: string }) {
  const { t } = useAppearance();
  const params = useParams<{ id?: string | string[] }>();
  const fromRoute = Array.isArray(params.id) ? params.id[0] : params.id;
  const id = accountId || fromRoute || "";
  const access = useAccess();
  const banksQuery = useBanks();
  const transactionsQuery = useTransactions();
  const banks = banksQuery.data ?? [];
  const bank = banks.find((item) => item.id === id);
  const transactions = (transactionsQuery.data ?? []).filter((transaction) => {
    if (
      !access.canSeeRecord({
        module: "accounting",
        warehouseId: transaction.warehouseId,
        createdById: transaction.createdById,
      })
    ) {
      return false;
    }
    return transactionsForAccount([transaction], banks, id).length > 0;
  });
  const [{ exportOpen, selected, exportError }, set] = usePageStore(() => ({
    exportOpen: false,
    selected: [...defaultColumns] as AccountExportColumn[],
    exportError: null as string | null,
  }));
  const columns = useMemo(
    () => accountExportColumns.map((column) => ({ id: column, label: accountExportHeaders([column], t)[0] ?? column })),
    [t],
  );
  const error =
    errorText(banksQuery.error, t("couldNotLoadAccounting")) ??
    errorText(transactionsQuery.error, t("couldNotLoadAccounting"));

  function toggle(column: string) {
    set(({ selected: current }) => ({ selected: current.includes(column as AccountExportColumn)
        ? current.filter((item) => item !== column)
        : [...current, column as AccountExportColumn] }));
    set({ exportError: null });
  }

  function exportRows() {
    const chosen = accountExportColumns.filter((column) => selected.includes(column));
    if (!chosen.length) {
      set({ exportError: t("chooseAtLeastOneColumn") });
      return null;
    }
    if (!transactions.length) {
      set({ exportError: t("noTransactionsToExport") });
      return null;
    }
    return {
      headers: accountExportHeaders(chosen, t),
      rows: accountExportRows(transactions, banks, chosen, t),
    };
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-zinc-400">{bank?.kind === "cash" ? t("cash") : t("bank")}</p>
          <h1 className="text-xl font-semibold text-zinc-800">{bank?.name ?? t("account")}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {bank ? `${bank.accountNumber || t("accountNumber")} · ${t("balance")} ${money(bank.balance)}` : t("loadingAccounting")}
          </p>
        </div>
        <Link href="/accounting" className="rounded-md border border-zinc-200 px-3 py-2 text-sm text-zinc-600">
          {t("accounts")}
        </Link>
      </div>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {!banksQuery.isPending && !bank ? <p className="text-sm text-rose-500">{t("couldNotLoadAccounting")}</p> : null}
      <ExportColumnsDrawer
        open={exportOpen}
        title={t("exportTransactions")}
        columns={columns}
        selected={selected}
        error={exportError}
        onClose={() => set({ exportOpen: false })}
        onToggle={toggle}
        onSelectAll={() => set({ selected: selected.length === accountExportColumns.length ? [] : [...accountExportColumns] })}
        onPdf={() => {
          const payload = exportRows();
          if (!payload) return;
          printTable(`${bank?.name ?? t("account")} ${t("transactionsTitle")}`, payload.headers, payload.rows);
          set({ exportOpen: false });
        }}
        onExcel={() => {
          const payload = exportRows();
          if (!payload) return;
          downloadExcel(`${(bank?.name ?? "account").toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-transactions.xls`, payload.headers, payload.rows);
          set({ exportOpen: false });
        }}
      />
      <DataTable
        title={t("transactionsTitle")}
        rows={transactions}
        getRowId={(transaction) => transaction.id}
        searchText={(transaction) =>
          `${transaction.reference} ${transaction.partyName} ${transaction.method} ${transaction.source}`
        }
        empty={t("noPaymentsYet")}
        columns={[
          {
            id: "date",
            header: t("date"),
            sortable: true,
            sortValue: (transaction) => transaction.createdAt,
            cell: (transaction) => new Date(transaction.createdAt).toLocaleString(),
          },
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (transaction) => transaction.reference,
            cell: (transaction) => transaction.reference,
          },
          {
            id: "source",
            header: t("type"),
            sortable: true,
            sortValue: (transaction) => transaction.source,
            cell: (transaction) => sourceLabel(transaction.source, t),
          },
          {
            id: "party",
            header: t("party"),
            sortable: true,
            sortValue: (transaction) => transaction.partyName,
            cell: (transaction) => transaction.partyName,
          },
          {
            id: "method",
            header: t("method"),
            sortable: true,
            sortValue: (transaction) => transaction.method,
            cell: (transaction) => (transaction.method === "bank" ? t("transfer") : t("cash")),
          },
          {
            id: "direction",
            header: t("direction"),
            sortable: true,
            sortValue: (transaction) => transaction.direction,
            cell: (transaction) => (transaction.direction === "in" ? t("directionIn") : t("directionOut")),
          },
          {
            id: "amount",
            header: t("amount"),
            sortable: true,
            sortValue: (transaction) => transaction.amount,
            cell: (transaction) => money(transaction.amount),
          },
          {
            id: "payslip",
            header: t("payslip"),
            cell: (transaction) => <PayslipLink url={transaction.payslipUrl} />,
          },
        ]}
        toolbar={() => (
          <>
            <ToolbarButton tone="green" onClick={() => { set({ exportError: null, exportOpen: true }); }}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => { set({ exportError: null, exportOpen: true }); }}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
    </div>
  );
}
