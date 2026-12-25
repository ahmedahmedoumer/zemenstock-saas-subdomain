"use client";

import { FormEvent, useEffect } from "react";
import { confirmAction } from "@/components/confirm-dialog";
import { CloseIcon, DataTable, FileIcon, FilterIcon, RowAction, ToolbarButton, ToolbarLink } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import { SearchSelect } from "@/components/search-select";
import {
  Expense,
  ExpenseCategory,
  createExpenseCategory,
  deleteExpense,
  deleteExpenseCategory,
  money,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { errorText, queryKeys, useExpenseCategories, useExpenses, useInvalidate, useWarehouses } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

const fieldClass = "h-10 w-full rounded-md border border-zinc-200 px-3 text-sm text-zinc-700";
const emptyExpenseFilter = { categoryId: "", warehouseId: "", from: "", to: "", paymentMethod: "" };

export function ExpensesView() {
  const access = useAccess();
  const { t } = useAppearance();
  const [{ filterOpen, draft, applied, actionError }, set] = usePageStore(() => ({
    filterOpen: false,
    draft: emptyExpenseFilter,
    applied: emptyExpenseFilter,
    actionError: null as string | null,
  }));
  const expensesQuery = useExpenses({
    categoryId: applied.categoryId || undefined,
    warehouseId: applied.warehouseId || undefined,
    from: applied.from || undefined,
    to: applied.to || undefined,
    paymentMethod: applied.paymentMethod || undefined,
  });
  const categoriesQuery = useExpenseCategories();
  const warehousesQuery = useWarehouses();
  const refresh = useInvalidate(queryKeys.expenses, queryKeys.expenseCategories);
  const expenses = (expensesQuery.data ?? []).filter((expense) =>
    access.canSeeRecord({ module: "expenses", warehouseId: expense.warehouseId, createdById: expense.createdById }),
  );
  const categories = categoriesQuery.data ?? [];
  const warehouses = (warehousesQuery.data ?? []).filter((warehouse) => access.allowsWarehouse(warehouse.id));
  const error =
    actionError ??
    errorText(expensesQuery.error, t("couldNotLoadExpenses")) ??
    errorText(categoriesQuery.error, t("couldNotLoadExpenses"));

  async function onDeleteExpense(expense: Expense) {
    if (!(await confirmAction(`${t("delete")} ${expense.reference}?`, { title: t("deleteExpenseTitle"), confirmLabel: t("delete") }))) return;
    try {
      await deleteExpense(expense.id);
      await refresh();
    } catch (cause) {
      set({ actionError: cause instanceof Error ? cause.message : t("couldNotDeleteExpense") });
    }
  }

  const headers = [t("reference"), t("category"), t("warehouse"), t("when"), t("payment"), t("amount")];
  const exportRows = (rows: Expense[]) =>
    rows.map((expense) => [
      expense.reference,
      expense.categoryName,
      expense.warehouseName,
      expense.schedule === "fixed" ? expense.date ?? "" : `${expense.startDate ?? ""} – ${expense.endDate ?? ""}`,
      expense.paymentMethod === "bank" ? expense.bankName ?? t("bank") : t("cash"),
      money(expense.amount),
    ]);

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <FilterDrawer
        open={filterOpen}
        title={t("filterExpenses")}
        onClose={() => set({ filterOpen: false })}
        onFilter={() => {
          set({ applied: draft, filterOpen: false });
        }}
        onReset={() => {
          set({ draft: emptyExpenseFilter, applied: emptyExpenseFilter });
        }}
      >
        <SearchSelect
          label={t("category")}
          value={draft.categoryId}
          onChange={(categoryId) => set({ draft: { ...draft, categoryId } })}
          options={categories.map((category) => ({ value: category.id, label: category.name }))}
          placeholder={t("chooseCategory")}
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
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("fromDate")}
          <input type="date" value={draft.from} onChange={(event) => set({ draft: { ...draft, from: event.target.value } })} className={drawerFieldClass} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("toDate")}
          <input type="date" value={draft.to} onChange={(event) => set({ draft: { ...draft, to: event.target.value } })} className={drawerFieldClass} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("payment")}
          <select
            value={draft.paymentMethod}
            onChange={(event) => set({ draft: { ...draft, paymentMethod: event.target.value } })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            <option value="cash">{t("cash")}</option>
            <option value="bank">{t("bank")}</option>
          </select>
        </label>
      </FilterDrawer>
      <DataTable
        title={t("expenses")}
        rows={expenses}
        minWidth={980}
        getRowId={(expense) => expense.id}
        searchText={(expense) =>
          `${expense.reference} ${expense.categoryName} ${expense.warehouseName} ${expense.details ?? ""} ${expense.paymentMethod}`
        }
        empty={t("noExpensesYet")}
        columns={[
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (expense) => expense.reference,
            cell: (expense) => expense.reference,
          },
          {
            id: "category",
            header: t("category"),
            sortable: true,
            sortValue: (expense) => expense.categoryName,
            cell: (expense) => expense.categoryName,
          },
          {
            id: "warehouse",
            header: t("warehouse"),
            sortable: true,
            sortValue: (expense) => expense.warehouseName,
            cell: (expense) => expense.warehouseName,
          },
          {
            id: "when",
            header: t("when"),
            sortable: true,
            sortValue: (expense) => expense.date ?? expense.startDate ?? "",
            cell: (expense) =>
              expense.schedule === "fixed"
                ? expense.date
                : `${expense.startDate} – ${expense.endDate}`,
          },
          {
            id: "split",
            header: t("daily"),
            sortable: true,
            sortValue: (expense) => expense.dailyAmount,
            cell: (expense) =>
              expense.schedule === "range" ? `${money(expense.dailyAmount)} ${t("perDay")}` : t("fixedDate"),
          },
          {
            id: "details",
            header: t("description"),
            cell: (expense) => expense.details || "—",
          },
          {
            id: "method",
            header: t("payment"),
            sortable: true,
            sortValue: (expense) => expense.paymentMethod,
            cell: (expense) => (expense.paymentMethod === "bank" ? expense.bankName ?? t("bank") : t("cash")),
          },
          {
            id: "amount",
            header: t("amount"),
            sortable: true,
            sortValue: (expense) => expense.amount,
            cell: (expense) => money(expense.amount),
          },
          {
            id: "action",
            header: t("action"),
            cell: (expense) =>
              access.can("expenses", "delete") ? (
                <RowAction tone="red" label={t("delete")} onClick={() => onDeleteExpense(expense)}>
                  <CloseIcon />
                </RowAction>
              ) : (
                "—"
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
            <ToolbarButton tone="green" onClick={() => printTable(t("expenses"), headers, exportRows(filtered))}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel("expenses.xls", headers, exportRows(filtered))}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
            {access.can("expenses", "create") ? (
              <ToolbarLink tone="purpleSolid" href="/expenses/new">
                {t("create")}
              </ToolbarLink>
            ) : null}
          </>
        )}
      />
    </div>
  );
}

export function ExpenseCategoriesView() {
  const access = useAccess();
  const { t } = useAppearance();
  const categoriesQuery = useExpenseCategories();
  const refresh = useInvalidate(queryKeys.expenseCategories);
  const categories = categoriesQuery.data ?? [];
  const [{ open, actionError }, set] = usePageStore(() => ({
    open: false,
    actionError: null as string | null,
  }));
  const error = actionError ?? errorText(categoriesQuery.error, t("couldNotLoadExpenses"));

  async function onDeleteCategory(category: ExpenseCategory) {
    if (!(await confirmAction(`${t("delete")} ${category.name}?`, { title: t("deleteCategoryTitle"), confirmLabel: t("delete") }))) return;
    try {
      await deleteExpenseCategory(category.id);
      await refresh();
    } catch (cause) {
      set({ actionError: cause instanceof Error ? cause.message : t("couldNotDeleteCategory") });
    }
  }

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <CategoryModal
        open={open}
        onClose={() => set({ open: false })}
        onSaved={() => {
          set({ open: false, actionError: null });
          void refresh();
        }}
        onError={(actionError) => set({ actionError })}
      />
      <DataTable
        title={t("expenseCategories")}
        rows={categories}
        minWidth={420}
        getRowId={(category) => category.id}
        searchText={(category) => category.name}
        empty={t("noCategoriesYet")}
        columns={[
          {
            id: "name",
            header: t("category"),
            sortable: true,
            sortValue: (category) => category.name,
            cell: (category) => category.name,
          },
          {
            id: "action",
            header: t("action"),
            cell: (category) =>
              access.can("expenses", "delete") ? (
                <RowAction tone="red" label={t("delete")} onClick={() => onDeleteCategory(category)}>
                  <CloseIcon />
                </RowAction>
              ) : (
                "—"
              ),
          },
        ]}
        toolbar={() =>
          access.can("expenses", "create") ? (
            <ToolbarButton
              tone="purpleSolid"
              onClick={() => {
                set({ actionError: null, open: true });
              }}
            >
              {t("create")}
            </ToolbarButton>
          ) : null
        }
      />
    </div>
  );
}

function CategoryModal({
  open,
  onClose,
  onSaved,
  onError,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useAppearance();
  const [{ name, pending, localError }, set] = usePageStore(() => ({
    name: "",
    pending: false,
    localError: null as string | null,
  }));

  useEffect(() => {
    if (!open) {
      set({ name: "", pending: false, localError: null });
    }
  }, [open, set]);

  if (!open) return null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    set({ pending: true });
    try {
      await createExpenseCategory(trimmed);
      onSaved();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t("couldNotSaveCategory");
      set({ localError: message });
      onError(message);
      set({ pending: false });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/30 p-4">
      <section className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium text-zinc-800">{t("createCategory")}</h2>
          <button type="button" className="text-2xl leading-none text-zinc-400" onClick={onClose} aria-label={t("close")}>
            ×
          </button>
        </div>
        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          {localError ? <p className="text-sm text-rose-500">{localError}</p> : null}
          <label className="block text-sm text-zinc-500">
            {t("categoryName")}
            <input
              value={name}
              onChange={(event) => set({ name: event.target.value })}
              required
              autoFocus
              placeholder={t("categoryName")}
              className={`${fieldClass} mt-1`}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm text-zinc-500">
              {t("cancel")}
            </button>
            <button type="submit" disabled={pending} className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white disabled:opacity-60">
              {pending ? t("saving") : t("saveCategory")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
