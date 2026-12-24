import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { ActionBar, Fab } from "@/components/fab";
import { FormSheet } from "@/components/form-sheet";
import { DateField } from "@/components/date-field";
import { SelectField } from "@/components/select-field";
import { FilterSheet, ListActions } from "@/components/filter-sheet";
import { Pager, usePage } from "@/components/list-controls";
import { Button, Field, FormFooter, Loading, Message, Notice, shadow } from "@/components/ui";
import { Expense, createExpense, createExpenseCategory } from "@/lib/api";
import { day, money, prettyDay } from "@/lib/format";
import { queryKeys, useExpenseCategories, useExpenses, useWarehouses } from "@/lib/queries";
import { exportCsv, exportPdf } from "@/lib/table-file";

const empty = { categoryId: "", warehouseId: "", from: "", to: "", paymentMethod: "" };

function ExpensesScreen() {
  const expenses = useExpenses();
  const categories = useExpenseCategories();
  const warehouses = useWarehouses();
  const client = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [applied, setApplied] = useState(empty);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [details, setDetails] = useState("");
  const [expenseDate, setExpenseDate] = useState(day(new Date()));
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rows = useMemo(() => {
    return (expenses.data ?? []).filter((expense) => {
      if (applied.categoryId && expense.categoryId !== applied.categoryId) return false;
      if (applied.warehouseId && expense.warehouseId !== applied.warehouseId) return false;
      if (applied.paymentMethod && expense.paymentMethod !== applied.paymentMethod) return false;
      const start = expense.date || expense.startDate || "";
      const end = expense.date || expense.endDate || start;
      if (applied.from && end && end < applied.from) return false;
      if (applied.to && start && start > applied.to) return false;
      return true;
    });
  }, [applied, expenses.data]);
  const pages = usePage(rows, `${rows.length}|${applied.categoryId}|${applied.warehouseId}|${applied.from}|${applied.to}|${applied.paymentMethod}`);
  const filtered = Object.values(applied).some(Boolean);

  const categoryMutation = useMutation({
    mutationFn: createExpenseCategory,
    onSuccess: async (category) => {
      await client.invalidateQueries({ queryKey: queryKeys.expenseCategories });
      setCategoryId(category.id);
      setCategoryOpen(false);
      setCategoryName("");
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const mutation = useMutation({
    mutationFn: createExpense,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.expenses });
      await client.invalidateQueries({ queryKey: ["dashboard"] });
      setOpen(false);
      setAmount("");
      setDetails("");
      setExpenseDate(day(new Date()));
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });

  function save() {
    const value = Number(amount);
    if (!categoryId || !warehouseId || !Number.isFinite(value) || value <= 0) {
      setError("Choose a category, a warehouse, and an amount greater than zero.");
      return;
    }
    mutation.mutate({
      categoryId,
      warehouseId,
      amount: value,
      paymentMethod: "cash",
      schedule: "fixed",
      date: expenseDate,
      details: details.trim() || null,
    });
  }

  function saveCategory() {
    const name = categoryName.trim();
    if (!name) {
      setError("Enter a category name.");
      return;
    }
    categoryMutation.mutate(name);
  }

  const exportRows = rows.map((expense) => [
    expense.reference,
    expense.categoryName,
    expense.warehouseName,
    expense.amount.toFixed(2),
    expense.date ?? expense.startDate ?? "",
  ]);

  if (expenses.isPending) return <Loading />;
  if (expenses.isError) return <Message title="Could not load expenses" detail={expenses.error.message} />;

  const categoryOptions = (categories.data ?? []).map((category) => ({ id: category.id, title: category.name }));

  if (open) {
    return (
      <View className="flex-1 bg-canvas">
        <ScrollView className="flex-1" contentContainerClassName="gap-3 p-4" keyboardShouldPersistTaps="handled">
          <SelectField
            label="Category"
            value={categoryId}
            placeholder={categoryOptions.length ? "Choose a category" : "No categories yet"}
            options={categoryOptions}
            onChange={setCategoryId}
            onAdd={() => {
              setError(null);
              setCategoryOpen(true);
            }}
          />
          <SelectField
            label="Warehouse"
            value={warehouseId}
            placeholder="Choose a warehouse"
            options={(warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }))}
            onChange={setWarehouseId}
          />
          <DateField label="Date" value={expenseDate} onChange={setExpenseDate} />
          <Field label="Amount" value={amount} onChangeText={setAmount} keyboard="decimal-pad" placeholder="0.00" />
          <Field label="Details" value={details} onChangeText={setDetails} placeholder="Optional note" />
        </ScrollView>
        <FormFooter>
          {error ? <Notice text={error} /> : null}
          <Button label="Cancel" tone="plain" onPress={() => setOpen(false)} />
          <Button label={mutation.isPending ? "Saving..." : "Save expense"} disabled={mutation.isPending} onPress={save} />
        </FormFooter>
        <FormSheet visible={categoryOpen} title="New category" onClose={() => setCategoryOpen(false)}>
          <Field label="Name" value={categoryName} onChangeText={setCategoryName} placeholder="Category name" />
          {error ? <Notice text={error} /> : null}
          <Button label={categoryMutation.isPending ? "Saving..." : "Add"} disabled={categoryMutation.isPending} onPress={saveCategory} />
        </FormSheet>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-canvas">
      <View className="gap-2 px-4 pt-3">
        <Pressable onPress={() => router.push("/expenses-categories" as never)} className="items-center rounded-xl bg-card px-3 py-3">
          <Text className="text-sm font-semibold text-brand">Expense categories</Text>
        </Pressable>
        <ListActions
          onFilter={() => {
            setDraft(applied);
            setFilterOpen(true);
          }}
          filtered={filtered}
          onExport={() => void exportPdf("Expenses", ["Reference", "Category", "Warehouse", "Amount", "Date"], exportRows)}
          onExcel={() => void exportCsv("Expenses", ["Reference", "Category", "Warehouse", "Amount", "Date"], exportRows)}
        />
      </View>
      <FlashListPlaceholder rows={pages.visible} />
      <Pager page={pages.page} total={pages.total} onPage={pages.setPage} />
      <ActionBar>
        <Fab onPress={() => setOpen(true)} />
      </ActionBar>
      <FilterSheet
        visible={filterOpen}
        title="Filter expenses"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setApplied(draft);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraft(empty);
          setApplied(empty);
        }}
      >
        <SelectField
          label="Category"
          value={draft.categoryId || null}
          placeholder="All categories"
          options={categoryOptions}
          onChange={(next) => setDraft({ ...draft, categoryId: next })}
          allowClear
        />
        <SelectField
          label="Warehouse"
          value={draft.warehouseId || null}
          placeholder="All warehouses"
          options={(warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }))}
          onChange={(next) => setDraft({ ...draft, warehouseId: next })}
          allowClear
        />
        <DateField label="From" value={draft.from} onChange={(from) => setDraft({ ...draft, from })} />
        <DateField label="To" value={draft.to} onChange={(to) => setDraft({ ...draft, to })} />
        <SelectField
          label="Payment"
          value={draft.paymentMethod || null}
          placeholder="All payments"
          options={[
            { id: "cash", title: "Cash" },
            { id: "bank", title: "Bank" },
          ]}
          onChange={(paymentMethod) => setDraft({ ...draft, paymentMethod })}
          allowClear
        />
      </FilterSheet>
    </View>
  );
}

function FlashListPlaceholder({ rows }: { rows: Expense[] }) {
  return (
    <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 72 }}>
      {rows.length === 0 ? <Message title="No expenses yet" fill={false} /> : null}
      {rows.map((item) => (
        <ExpenseRow key={item.id} expense={item} />
      ))}
    </ScrollView>
  );
}

function ExpenseRow({ expense }: { expense: Expense }) {
  return (
    <View style={shadow} className="mb-3 rounded-2xl bg-card px-4 py-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-base font-semibold text-ink">{expense.categoryName}</Text>
        <Text className="text-sm font-semibold text-ink">{money(expense.amount)}</Text>
      </View>
      <Text className="text-sm text-muted">
        {expense.reference} · {expense.warehouseName} · {prettyDay(expense.date)}
      </Text>
    </View>
  );
}

export default withModule("expenses", ExpensesScreen);
