"use client";

import { FormEvent, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { confirmAction } from "@/components/confirm-dialog";
import { CloseIcon, DataTable, FileIcon, RowAction, ToolbarButton } from "@/components/data-table";
import { ExportColumnsDrawer } from "@/components/export-columns-drawer";
import { SearchSelect } from "@/components/search-select";
import { Bank, createBank, deleteBank, money } from "@/lib/api";
import {
  accountExportColumns,
  accountExportHeaders,
  accountExportRows,
  transactionsForAccount,
  type AccountExportColumn,
} from "@/lib/account-export";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { errorText, queryKeys, useBanks, useInvalidate, useTransactions } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

const defaultColumns = accountExportColumns.filter((column) => column !== "payslip");

export function AccountingView() {
  const access = useAccess();
  const { t } = useAppearance();
  const params = useSearchParams();
  const banksQuery = useBanks();
  const transactionsQuery = useTransactions();
  const refresh = useInvalidate(queryKeys.banks);
  const banks = banksQuery.data ?? [];
  const transactions = (transactionsQuery.data ?? []).filter((transaction) =>
    access.canSeeRecord({
      module: "accounting",
      warehouseId: transaction.warehouseId,
      createdById: transaction.createdById,
    }),
  );
  const [{ open, exportOpen, accountId, selected, exportError, actionError }, set] = usePageStore(() => ({
    open: false,
    exportOpen: false,
    accountId: "",
    selected: [...defaultColumns] as AccountExportColumn[],
    exportError: null as string | null,
    actionError: null as string | null,
  }));
  const error =
    actionError ??
    errorText(banksQuery.error, t("couldNotLoadAccounting")) ??
    errorText(transactionsQuery.error, t("couldNotLoadAccounting"));
  const exportColumns = useMemo(
    () => accountExportColumns.map((column) => ({ id: column, label: accountExportHeaders([column], t)[0] ?? column })),
    [t],
  );

  function toggleColumn(column: string) {
    set(({ selected: current }) => ({ selected: current.includes(column as AccountExportColumn)
        ? current.filter((item) => item !== column)
        : [...current, column as AccountExportColumn] }));
    set({ exportError: null });
  }

  function exportPayload() {
    const chosen = accountExportColumns.filter((column) => selected.includes(column));
    if (!chosen.length) {
      set({ exportError: t("chooseAtLeastOneColumn") });
      return null;
    }
    const rows = accountId ? transactionsForAccount(transactions, banks, accountId) : transactions;
    if (!rows.length) {
      set({ exportError: t("noTransactionsToExport") });
      return null;
    }
    const account = banks.find((bank) => bank.id === accountId);
    return {
      title: `${account?.name ?? t("allAccounts")} ${t("transactionsTitle")}`,
      filename: `${(account?.name ?? "accounts").toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-transactions.xls`,
      headers: accountExportHeaders(chosen, t),
      rows: accountExportRows(rows, banks, chosen, t),
    };
  }

  useEffect(() => {
    if (params.get("action") === "create") set({ open: true });
  }, [params, set]);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await createBank({
        name: String(data.get("name") ?? ""),
        accountNumber: String(data.get("accountNumber") ?? ""),
        openingBalance: Number(data.get("openingBalance") || 0),
      });
      form.reset();
      set({ open: false, actionError: null });
      void refresh();
    } catch (cause) {
      set({ actionError: cause instanceof Error ? cause.message : t("couldNotSaveBank") });
    }
  }

  async function onDelete(bank: Bank) {
    if (!(await confirmAction(`${t("delete")} ${bank.name}?`, { title: t("deleteAccountTitle"), confirmLabel: t("delete") }))) return;
    try {
      await deleteBank(bank.id);
      await refresh();
    } catch (cause) {
      set({ actionError: cause instanceof Error ? cause.message : t("couldNotDeleteBank") });
    }
  }

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <ExportColumnsDrawer
        open={exportOpen}
        title={t("exportTransactions")}
        columns={exportColumns}
        selected={selected}
        error={exportError}
        onClose={() => set({ exportOpen: false })}
        onToggle={toggleColumn}
        onSelectAll={() => set({ selected: selected.length === accountExportColumns.length ? [] : [...accountExportColumns] })}
        onPdf={() => {
          const payload = exportPayload();
          if (!payload) return;
          printTable(payload.title, payload.headers, payload.rows);
          set({ exportOpen: false });
        }}
        onExcel={() => {
          const payload = exportPayload();
          if (!payload) return;
          downloadExcel(payload.filename, payload.headers, payload.rows);
          set({ exportOpen: false });
        }}
      >
        <SearchSelect
          label={t("account")}
          value={accountId}
          onChange={(accountId) => set({ accountId })}
          options={banks.map((bank) => ({ value: bank.id, label: bank.name }))}
          placeholder={t("chooseAccount")}
          emptyLabel={t("allAccounts")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
      </ExportColumnsDrawer>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/30 p-4">
          <form onSubmit={onCreate} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-zinc-800">{t("addBank")}</h2>
              <button type="button" className="text-sm text-zinc-500" onClick={() => set({ open: false })}>
                {t("close")}
              </button>
            </div>
            <input name="name" required placeholder={t("bankName")} className="h-10 w-full rounded-md border border-zinc-200 px-3 text-sm" />
            <input name="accountNumber" placeholder={t("accountNumber")} className="h-10 w-full rounded-md border border-zinc-200 px-3 text-sm" />
            <input
              name="openingBalance"
              type="number"
              step="0.01"
              placeholder={t("openingBalancePlaceholder")}
              className="h-10 w-full rounded-md border border-zinc-200 px-3 text-sm"
            />
            <button type="submit" className="h-10 w-full rounded-md bg-[var(--theme)] text-sm text-white">
              {t("saveBank")}
            </button>
          </form>
        </div>
      ) : null}
      <DataTable
        title={t("accounts")}
        rows={banks}
        minWidth={520}
        getRowId={(bank) => bank.id}
        searchText={(bank) => `${bank.name} ${bank.accountNumber ?? ""} ${bank.kind ?? ""}`}
        empty={t("noAccountsYet")}
        columns={[
          {
            id: "name",
            header: t("account"),
            sortable: true,
            sortValue: (bank) => bank.name,
            cell: (bank) => (
              <Link href={`/accounting/${bank.id}`} className="font-medium text-[var(--theme)]">
                {bank.name}
              </Link>
            ),
          },
          {
            id: "kind",
            header: t("accountType"),
            sortable: true,
            sortValue: (bank) => bank.kind ?? "bank",
            cell: (bank) => (bank.kind === "cash" ? t("cash") : t("bank")),
          },
          {
            id: "number",
            header: t("number"),
            sortable: true,
            sortValue: (bank) => bank.accountNumber ?? "",
            cell: (bank) => bank.accountNumber ?? "—",
          },
          {
            id: "opening",
            header: t("opening"),
            sortable: true,
            sortValue: (bank) => bank.openingBalance,
            cell: (bank) => money(bank.openingBalance),
          },
          {
            id: "balance",
            header: t("balance"),
            sortable: true,
            sortValue: (bank) => bank.balance,
            cell: (bank) => <span className={bank.balance < 0 ? "font-medium text-rose-500" : ""}>{money(bank.balance)}</span>,
          },
          {
            id: "action",
            header: t("action"),
            cell: (bank) =>
              bank.kind === "cash" || !access.can("accounting", "delete") ? (
                "—"
              ) : (
                <RowAction tone="red" label={t("delete")} onClick={() => onDelete(bank)}>
                  <CloseIcon />
                </RowAction>
              ),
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
            {access.can("accounting", "create") ? (
              <ToolbarButton tone="purpleSolid" onClick={() => set({ open: true })}>
                {t("addBank")}
              </ToolbarButton>
            ) : null}
          </>
        )}
      />
    </div>
  );
}
