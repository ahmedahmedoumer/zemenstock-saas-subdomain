"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BankPaymentFields } from "@/components/bank-payment-fields";
import { useAccess } from "@/lib/access";
import { cachedWarehouses, cachedBanks } from "@/lib/queries";
import { useAppearance } from "@/lib/appearance";
import { DateField } from "@/components/date-range";
import {
  Bank,
  ExpenseCategory,
  ExpenseSchedule,
  PaymentMethod,
  Warehouse,
  createExpense,
    getExpenseCategories,
    withPayslip,
} from "@/lib/api";

const fieldClass = "h-10 w-full rounded-md border border-zinc-200 px-3 text-sm text-zinc-700";

export function ExpenseForm() {
  const access = useAccess();
  const { t } = useAppearance();
  const router = useRouter();
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [schedule, setSchedule] = useState<ExpenseSchedule>("fixed");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [bankId, setBankId] = useState("");
  const [payslip, setPayslip] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getExpenseCategories(), cachedWarehouses(), cachedBanks()])
      .then(([categoryRows, warehouseRows, bankRows]) => {
        setCategories(categoryRows);
        setWarehouses(warehouseRows);
        setBanks(bankRows);
        setBankId(bankRows[0]?.id ?? "");
        setError(null);
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : t("couldNotOpenExpenseForm"));
      })
      .finally(() => setLoading(false));
  }, [t]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t("amountGreaterThanZero"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await createExpense(
        await withPayslip(method, payslip, {
          categoryId: String(form.get("categoryId") ?? ""),
          warehouseId: String(form.get("warehouseId") ?? ""),
          amount,
          paymentMethod: method,
          bankId: method === "bank" ? bankId : null,
          details: String(form.get("details") ?? "") || null,
          schedule,
          date: schedule === "fixed" ? String(form.get("date") ?? "") : null,
          startDate: schedule === "range" ? String(form.get("startDate") ?? "") : null,
          endDate: schedule === "range" ? String(form.get("endDate") ?? "") : null,
        }),
      );
      router.push("/expenses");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("couldNotSaveExpense"));
      setPending(false);
    }
  }

  if (loading) return <p className="text-sm text-zinc-400">{t("loadingExpenseForm")}</p>;

  return (
    <form onSubmit={onSubmit} className="rounded-2xl bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-5">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-zinc-800">{t("createExpense")}</h1>
        <p className="mt-1 text-sm text-zinc-400">{t("createExpenseSubtitle")}</p>
      </div>
      {error ? <p className="mb-4 text-sm text-rose-500">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-zinc-500">
          {t("category")}
          <select name="categoryId" required defaultValue="" className={`${fieldClass} mt-1`}>
            <option value="" disabled>
              {categories.length ? t("chooseCategory") : t("createCategoryBeforeExpense")}
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("warehouse")}
          <select name="warehouseId" required defaultValue="" className={`${fieldClass} mt-1`}>
            <option value="" disabled>
              {t("chooseWarehouseExpense")}
            </option>
            {warehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id)).map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("amount")}
          <input name="amount" type="number" min="0.01" step="0.01" required placeholder="0.00" className={`${fieldClass} mt-1`} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("paymentMethod")}
          <select
            name="paymentMethod"
            value={method}
            onChange={(event) => setMethod(event.target.value as PaymentMethod)}
            className={`${fieldClass} mt-1`}
          >
            <option value="cash">{t("cash")}</option>
            <option value="bank">{t("bank")}</option>
          </select>
        </label>
        {method === "bank" ? (
          <div className="md:col-span-2">
            <BankPaymentFields banks={banks} bankId={bankId} onBankId={setBankId} onFile={setPayslip} />
          </div>
        ) : null}
        <label className="block text-sm text-zinc-500">
          {t("schedule")}
          <select
            name="schedule"
            value={schedule}
            onChange={(event) => setSchedule(event.target.value as ExpenseSchedule)}
            className={`${fieldClass} mt-1`}
          >
            <option value="fixed">{t("fixedDate")}</option>
            <option value="range">{t("dateRange")}</option>
          </select>
        </label>
        {schedule === "fixed" ? (
          <DateField label={t("date")} name="date" required />
        ) : (
          <>
            <DateField label={t("startDate")} name="startDate" required />
            <DateField label={t("endDate")} name="endDate" required />
          </>
        )}
        <label className="block text-sm text-zinc-500 sm:col-span-2">
          {t("description")}
          <textarea name="details" rows={3} placeholder={t("optionalNote")} className={`${fieldClass} mt-1 h-auto py-2`} />
        </label>
      </div>
      {schedule === "range" ? <p className="mt-3 text-xs text-zinc-400">{t("expenseRangeSplitHint")}</p> : null}
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className="h-10 w-full rounded-md bg-[var(--theme)] px-4 text-sm text-white disabled:opacity-60 sm:w-auto">
          {pending ? t("saving") : t("saveExpense")}
        </button>
        <button type="button" onClick={() => router.push("/expenses")} className="h-10 w-full text-sm text-zinc-500 sm:w-auto">
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}