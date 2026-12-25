"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { confirmAction } from "@/components/confirm-dialog";
import { DataTable, FileIcon, FilterIcon, PlusIcon, RowMenu, ToolbarButton, ToolbarLink } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import { DateRange } from "@/components/date-range";
import {
  Product,
  ProductionRun,
  RecipeFormula,
  Warehouse,
  createProduction,
  createRecipe,
  deleteProduction,
  deleteRecipe,
  getProduction,
  getProducts,
  getRecipe,
  getRecipes,
    money,
  nextProductionReference,
  updateProduction,
  updateRecipe,
} from "@/lib/api";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { cachedWarehouses, errorText, queryKeys, useInvalidate, useProductionReport, useProductions, useRecipes, useWarehouses } from "@/lib/queries";

type DraftIngredient = {
  productId: string;
  name: string;
  code: string;
  unit: string;
  cost: number;
  qty: string;
  wastePercent: string;
};

const fieldClass = "h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm text-[#222] outline-none focus:border-[var(--theme)]";

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function qtyText(value: number) {
  return value.toFixed(2);
}

function todayInput() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function yearStart() {
  return `${new Date().getFullYear()}-01-01`;
}

function onHand(products: Product[], productId: string, warehouseId: string) {
  return products.find((item) => item.id === productId)?.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
}

export function ProductionList() {
  const access = useAccess();
  const { t } = useAppearance();
  const emptyProductionFilter = { warehouseId: "", from: "", to: "" };
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(emptyProductionFilter);
  const [applied, setApplied] = useState(emptyProductionFilter);
  const productionsQuery = useProductions(true, {
    warehouseId: applied.warehouseId || undefined,
    from: applied.from || undefined,
    to: applied.to || undefined,
  });
  const warehousesQuery = useWarehouses();
  const refresh = useInvalidate(queryKeys.productions, queryKeys.products);
  const rows = (productionsQuery.data ?? []).filter((row) =>
    access.canSeeRecord({ module: "production", warehouseId: row.warehouseId, createdById: row.createdById }),
  );
  const warehouses = (warehousesQuery.data ?? []).filter((warehouse) => access.allowsWarehouse(warehouse.id));
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? errorText(productionsQuery.error, t("couldNotLoadProduction"));

  async function onDelete(row: ProductionRun) {
    if (
      !(await confirmAction(`${t("delete")} ${row.reference}? ${t("deleteProductionHint")}`, {
        title: t("deleteProductionTitle"),
        confirmLabel: t("delete"),
      }))
    )
      return;
    try {
      await deleteProduction(row.id);
      await refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("couldNotDeleteProduction"));
    }
  }

  const headers = [t("date"), t("reference"), t("recipeFormula"), t("product"), t("goodQty"), t("outputWaste"), t("totalCost"), t("totalPrice")];

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <FilterDrawer
        open={filterOpen}
        title={t("filterProduction")}
        onClose={() => setFilterOpen(false)}
        onFilter={() => {
          setApplied(draft);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraft(emptyProductionFilter);
          setApplied(emptyProductionFilter);
        }}
      >
        <label className="block text-sm text-zinc-500">
          {t("warehouse")}
          <select
            value={draft.warehouseId}
            onChange={(event) => setDraft({ ...draft, warehouseId: event.target.value })}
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
          <input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} className={drawerFieldClass} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("toDate")}
          <input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} className={drawerFieldClass} />
        </label>
      </FilterDrawer>
      <DataTable
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.reference} ${row.recipeName} ${row.productName} ${row.warehouseName}`}
        empty={t("noProductionsYet")}
        columns={[
          { id: "date", header: t("date"), sortable: true, sortValue: (row) => row.createdAt, cell: (row) => row.date },
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (row) => row.reference,
            cell: (row) => (
              <Link href={`/production/${row.id}`} className="font-medium text-[var(--theme)]">
                {row.reference}
              </Link>
            ),
          },
          { id: "recipe", header: t("recipeFormula"), sortable: true, sortValue: (row) => row.recipeName, cell: (row) => row.recipeName },
          { id: "product", header: t("product"), sortable: true, sortValue: (row) => row.productName, cell: (row) => row.productName },
          { id: "good", header: t("goodQty"), sortable: true, sortValue: (row) => row.goodQty, cell: (row) => <span className="text-[#1f9d55]">+{qtyText(row.goodQty)}</span> },
          { id: "waste", header: t("outputWaste"), sortable: true, sortValue: (row) => row.outputWasteQty, cell: (row) => qtyText(row.outputWasteQty) },
          { id: "cost", header: t("totalCost"), sortable: true, sortValue: (row) => row.totalCost, cell: (row) => money(row.totalCost) },
          { id: "price", header: t("totalPrice"), sortable: true, sortValue: (row) => row.totalPrice, cell: (row) => money(row.totalPrice) },
          {
            id: "action",
            header: t("action"),
            cell: (row) => (
              <RowMenu
                items={[
                  ...(access.can("production", "edit") ? [{ label: t("edit"), href: `/production/${row.id}/edit` }] : []),
                  ...(access.can("production", "delete") ? [{ label: t("delete"), danger: true, onClick: () => onDelete(row) }] : []),
                  ...(access.can("production", "view") ? [{ label: t("viewDetail"), href: `/production/${row.id}` }] : []),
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
                setDraft(applied);
                setFilterOpen(true);
              }}
            >
              <FilterIcon /> {t("filter")}
            </ToolbarButton>
            <ToolbarButton
              tone="green"
              onClick={() =>
                printTable(
                  t("production"),
                  headers,
                  filtered.map((row) => [row.date, row.reference, row.recipeName, row.productName, qtyText(row.goodQty), qtyText(row.outputWasteQty), money(row.totalCost), money(row.totalPrice)]),
                )
              }
            >
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton
              tone="red"
              onClick={() =>
                downloadExcel(
                  "production.xls",
                  headers,
                  filtered.map((row) => [row.date, row.reference, row.recipeName, row.productName, qtyText(row.goodQty), qtyText(row.outputWasteQty), money(row.totalCost), money(row.totalPrice)]),
                )
              }
            >
              <FileIcon /> {t("excel")}
            </ToolbarButton>
            {access.can("production", "create") ? (
              <ToolbarLink tone="purpleSolid" href="/production/new">
                <PlusIcon /> {t("create")}
              </ToolbarLink>
            ) : null}
          </>
        )}
      />
    </div>
  );
}

export function ProductionForm({ documentId }: { documentId?: string }) {
  const access = useAccess();
  const { t } = useAppearance();
  const router = useRouter();
  const refresh = useInvalidate(queryKeys.productions, queryKeys.products);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [recipes, setRecipes] = useState<RecipeFormula[]>([]);
  const [reference, setReference] = useState("");
  const [recipeId, setRecipeId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [date, setDate] = useState(todayInput);
  const [batches, setBatches] = useState("1");
  const [outputWaste, setOutputWaste] = useState("0");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [owned, setOwned] = useState<ProductionRun | null>(null);

  useEffect(() => {
    Promise.all([
      cachedWarehouses(),
      getProducts(),
      getRecipes(),
      documentId ? getProduction(documentId) : nextProductionReference(),
    ])
      .then(([warehouseRows, productRows, recipeRows, extra]) => {
        setWarehouses(warehouseRows);
        setProducts(productRows);
        setRecipes(recipeRows);
        if (documentId) {
          const existing = extra as ProductionRun;
          setOwned(existing);
          setReference(existing.reference);
          setRecipeId(existing.recipeId);
          setWarehouseId(existing.warehouseId);
          setDate(existing.date || existing.createdAt.slice(0, 10));
          setBatches(String(existing.batches));
          setOutputWaste(String(existing.outputWasteQty));
          setNotes(existing.notes ?? "");
        } else {
          setWarehouseId(warehouseRows[0]?.id ?? "");
          setRecipeId(recipeRows[0]?.id ?? "");
          setReference(extra.reference);
        }
        setReady(true);
      })
      .catch((cause: unknown) => setMessage(cause instanceof Error ? cause.message : t("couldNotLoadProduction")));
  }, [documentId]);

  const recipe = recipes.find((item) => item.id === recipeId) ?? null;
  const batchCount = Number(batches);
  const wasteQty = Number(outputWaste);
  const preview = useMemo(() => {
    if (!recipe || !Number.isFinite(batchCount) || batchCount <= 0) return null;
    const wasted = Number.isFinite(wasteQty) && wasteQty > 0 ? wasteQty : 0;
    const plannedQty = round2(recipe.yieldQty * batchCount);
    const goodQty = round2(plannedQty - wasted);
    const lines = recipe.lines.map((line) => {
      const baseQty = round2(line.qty * batchCount);
      const ingredientWaste = round2((baseQty * line.wastePercent) / 100);
      const deductQty = round2(baseQty + ingredientWaste);
      return { ...line, baseQty, ingredientWaste, deductQty, lineCost: round2(deductQty * line.unitCost) };
    });
    const totalCost = round2(lines.reduce((sum, line) => sum + line.lineCost, 0));
    return {
      plannedQty,
      goodQty,
      lines,
      totalCost,
      unitCost: goodQty > 0 ? round2(totalCost / goodQty) : totalCost,
      unitPrice: recipe.price,
      totalPrice: goodQty > 0 ? round2(goodQty * recipe.price) : 0,
    };
  }, [recipe, batchCount, wasteQty]);

  function available(productId: string) {
    const current = onHand(products, productId, warehouseId);
    if (!owned || owned.warehouseId !== warehouseId) return current;
    const returned = owned.lines.find((line) => line.productId === productId)?.deductQty ?? 0;
    const removed = owned.productId === productId ? owned.goodQty : 0;
    return round2(current + returned - removed);
  }

  async function save() {
    if (!recipeId || !warehouseId) {
      setMessage(t("chooseRecipe"));
      return;
    }
    if (!preview || preview.goodQty < -0.001) {
      setMessage(t("outputWasteTooHigh"));
      return;
    }
    const short = preview.lines.find((line) => available(line.productId) + 0.001 < line.deductQty);
    if (short) {
      setMessage(`${short.productName} does not have enough stock in this warehouse`);
      return;
    }
    setPending(true);
    setMessage(null);
    const body = {
      recipeId,
      warehouseId,
      batches: batchCount,
      outputWasteQty: Number.isFinite(wasteQty) ? wasteQty : 0,
      notes: notes.trim() || null,
      date,
    };
    try {
      if (documentId) await updateProduction(documentId, body);
      else await createProduction(body);
      await refresh();
      router.push("/production");
      router.refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t("couldNotSaveProduction"));
      setPending(false);
    }
  }

  if (!ready && !message) return <p>{t("loadingForm")}</p>;
  if (documentId && owned && access.ready && !access.canSeeRecord({ module: "production", warehouseId: owned.warehouseId, createdById: owned.createdById })) {
    return <NotAuthorized />;
  }

  const title = documentId ? t("editProduction") : t("createProduction");

  return (
    <div>
      <PageHeading crumb={t("allProductions")} crumbHref="/production" title={title} />
      <section className="rounded-md border border-[#e6e8ef] bg-white p-4 sm:p-5">
        <p className="mb-4 text-sm text-zinc-500">{t("productionStockHint")}</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <label className="block">
            <FieldLabel>{t("reference")}</FieldLabel>
            <input value={reference} readOnly className={`${fieldClass} bg-[#f7f8fb]`} />
          </label>
          <label className="block">
            <FieldLabel required>{t("date")}</FieldLabel>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className={fieldClass} />
          </label>
          <label className="block">
            <FieldLabel required>{t("recipeFormula")}</FieldLabel>
            <select value={recipeId} onChange={(event) => setRecipeId(event.target.value)} className={fieldClass}>
              <option value="" disabled>
                {t("chooseRecipe")}
              </option>
              {recipes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.productName}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <FieldLabel required>{t("warehouse")}</FieldLabel>
            <select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} className={fieldClass}>
              <option value="" disabled>
                {t("chooseWarehouse")}
              </option>
              {warehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id)).map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <FieldLabel required>{t("batches")}</FieldLabel>
            <input type="number" min="0.01" step="0.01" value={batches} onChange={(event) => setBatches(event.target.value)} className={fieldClass} />
          </label>
          <label className="block">
            <FieldLabel>{t("outputWaste")}</FieldLabel>
            <input type="number" min="0" step="0.01" value={outputWaste} onChange={(event) => setOutputWaste(event.target.value)} className={fieldClass} />
          </label>
        </div>
        {!recipes.length ? (
          <p className="mt-4 text-sm text-zinc-500">
            <Link href="/production/recipes/new" className="text-[var(--theme)]">
              {t("createRecipe")}
            </Link>
          </p>
        ) : null}
        {preview ? (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="bg-[#d5d8e0] text-zinc-700">
                    <th className="px-3 py-2.5 font-medium">{t("ingredient")}</th>
                    <th className="px-3 py-2.5 font-medium">{t("stock")}</th>
                    <th className="px-3 py-2.5 font-medium">{t("wastePercent")}</th>
                    <th className="px-3 py-2.5 font-medium">{t("deducted")}</th>
                    <th className="px-3 py-2.5 font-medium">{t("cost")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.lines.map((line) => {
                    const stock = available(line.productId);
                    const short = stock + 0.001 < line.deductQty;
                    return (
                      <tr key={line.productId} className="border-b border-[#f0f1f5]">
                        <td className="px-3 py-2">
                          {line.productName} <span className="text-zinc-400">{line.productCode}</span>
                        </td>
                        <td className={`px-3 py-2 ${short ? "text-rose-500" : ""}`}>{qtyText(stock)}</td>
                    <td className="px-3 py-2">{qtyText(line.wastePercent)}%</td>
                    <td className="px-3 py-2">{qtyText(line.deductQty)}</td>
                        <td className="px-3 py-2">{money(line.lineCost)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label={t("goodQty")} value={`+${qtyText(Math.max(preview.goodQty, 0))}`} />
              <Stat label={t("unitCost")} value={money(preview.unitCost)} />
              <Stat label={t("totalCost")} value={money(preview.totalCost)} />
              <Stat label={t("unitPrice")} value={money(preview.unitPrice)} />
              <Stat label={t("totalPrice")} value={money(preview.totalPrice)} />
            </div>
          </>
        ) : null}
        <label className="mt-4 block">
          <FieldLabel>{t("note")}</FieldLabel>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} className="w-full rounded-md border border-[#e4e6ee] bg-[#f7f8fb] px-3 py-2 text-sm outline-none focus:border-[var(--theme)]" />
        </label>
        {message ? <p className="mt-3 text-sm text-rose-500">{message}</p> : null}
        <button type="button" disabled={pending || !recipe} onClick={save} className="mt-4 rounded-md bg-[var(--theme)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? t("saving") : t("submit")}
        </button>
      </section>
    </div>
  );
}

export function ProductionDetail({ id }: { id: string }) {
  const access = useAccess();
  const { t } = useAppearance();
  const [row, setRow] = useState<ProductionRun | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getProduction(id)
      .then(setRow)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : t("couldNotLoadProduction")));
  }, [id]);

  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!row || !access.ready) return <p>{t("loading")}</p>;
  if (!access.canSeeRecord({ module: "production", warehouseId: row.warehouseId, createdById: row.createdById })) return <NotAuthorized />;

  return (
    <div className="space-y-4">
      <PageHeading crumb={t("allProductions")} crumbHref="/production" title={row.reference} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("recipeFormula")} value={row.recipeName} />
        <Stat label={t("warehouse")} value={row.warehouseName} />
        <Stat label={t("finishedProduct")} value={row.productName} />
        <Stat label={t("date")} value={row.date} />
        <Stat label={t("plannedQty")} value={qtyText(row.plannedQty)} />
        <Stat label={t("outputWaste")} value={qtyText(row.outputWasteQty)} />
        <Stat label={t("goodQty")} value={`+${qtyText(row.goodQty)}`} />
        <Stat label={t("ingredientWaste")} value={qtyText(row.ingredientWasteQty)} />
      </div>
      <div className="overflow-x-auto rounded-md border border-[#e6e8ef] bg-white">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="bg-[#d5d8e0] text-zinc-700">
              <th className="px-3 py-2.5 font-medium">{t("ingredient")}</th>
              <th className="px-3 py-2.5 font-medium">{t("qty")}</th>
              <th className="px-3 py-2.5 font-medium">{t("wastePercent")}</th>
              <th className="px-3 py-2.5 font-medium">{t("deducted")}</th>
              <th className="px-3 py-2.5 font-medium">{t("unitCost")}</th>
              <th className="px-3 py-2.5 font-medium">{t("cost")}</th>
            </tr>
          </thead>
          <tbody>
            {row.lines.map((line) => (
              <tr key={line.productId} className="border-b border-[#f0f1f5]">
                <td className="px-3 py-2">{line.productName}</td>
                <td className="px-3 py-2">{qtyText(line.baseQty)}</td>
                <td className="px-3 py-2">{qtyText(line.wastePercent)}%</td>
                <td className="px-3 py-2 text-[#ef5350]">-{qtyText(line.deductQty)}</td>
                <td className="px-3 py-2">{money(line.unitCost)}</td>
                <td className="px-3 py-2">{money(line.lineCost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("unitCost")} value={money(row.unitCost)} />
        <Stat label={t("totalCost")} value={money(row.totalCost)} />
        <Stat label={t("wasteCost")} value={money(row.wasteCost)} />
        <Stat label={t("unitPrice")} value={money(row.unitPrice)} />
        <Stat label={t("totalPrice")} value={money(row.totalPrice)} />
        <Stat label={t("margin")} value={money(row.margin)} />
      </div>
      {row.notes ? <p className="text-sm text-zinc-600">{row.notes}</p> : null}
    </div>
  );
}

export function RecipeList() {
  const access = useAccess();
  const { t } = useAppearance();
  const recipesQuery = useRecipes();
  const refresh = useInvalidate(queryKeys.recipes);
  const rows = recipesQuery.data ?? [];
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? errorText(recipesQuery.error, t("couldNotLoadRecipes"));

  async function onDelete(row: RecipeFormula) {
    if (!(await confirmAction(`${t("delete")} ${row.name}?`, { title: t("deleteRecipeTitle"), confirmLabel: t("delete") }))) return;
    try {
      await deleteRecipe(row.id);
      await refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("couldNotDeleteRecipe"));
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <DataTable
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.name} ${row.productName} ${row.lines.map((line) => line.productName).join(" ")}`}
        empty={t("noRecipesYet")}
        columns={[
          { id: "name", header: t("recipeName"), sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
          { id: "product", header: t("finishedProduct"), sortable: true, sortValue: (row) => row.productName, cell: (row) => row.productName },
          { id: "yield", header: t("yieldPerBatch"), sortable: true, sortValue: (row) => row.yieldQty, cell: (row) => qtyText(row.yieldQty) },
          { id: "ingredients", header: t("ingredients"), sortValue: (row) => row.lines.length, cell: (row) => String(row.lines.length) },
          { id: "price", header: t("unitPrice"), sortable: true, sortValue: (row) => row.price, cell: (row) => money(row.price) },
          {
            id: "action",
            header: t("action"),
            cell: (row) => (
              <RowMenu
                items={[
                  ...(access.can("production", "edit") ? [{ label: t("edit"), href: `/production/recipes/${row.id}/edit` }] : []),
                  ...(access.can("production", "delete") ? [{ label: t("delete"), danger: true, onClick: () => onDelete(row) }] : []),
                ]}
              />
            ),
          },
        ]}
        toolbar={() =>
          access.can("production", "create") ? (
            <ToolbarLink tone="purpleSolid" href="/production/recipes/new">
              <PlusIcon /> {t("create")}
            </ToolbarLink>
          ) : null
        }
      />
    </div>
  );
}

export function RecipeForm({ documentId }: { documentId?: string }) {
  const { t } = useAppearance();
  const router = useRouter();
  const refresh = useInvalidate(queryKeys.recipes);
  const [products, setProducts] = useState<Product[]>([]);
  const [name, setName] = useState("");
  const [productId, setProductId] = useState("");
  const [yieldQty, setYieldQty] = useState("1");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftIngredient[]>([]);
  const [query, setQuery] = useState("");
  const [outputQuery, setOutputQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([getProducts(), documentId ? getRecipe(documentId) : Promise.resolve(null)])
      .then(([productRows, existing]) => {
        setProducts(productRows);
        if (existing) {
          setName(existing.name);
          setProductId(existing.productId);
          setYieldQty(String(existing.yieldQty));
          setNotes(existing.notes ?? "");
          setOutputQuery(existing.productName);
          setLines(
            existing.lines.map((line) => ({
              productId: line.productId,
              name: line.productName,
              code: line.productCode,
              unit: line.unit,
              cost: line.unitCost,
              qty: String(line.qty),
              wastePercent: String(line.wastePercent),
            })),
          );
        }
        setReady(true);
      })
      .catch((cause: unknown) => setMessage(cause instanceof Error ? cause.message : t("couldNotLoadRecipes")));
  }, [documentId]);

  const output = products.find((item) => item.id === productId) ?? null;
  const matches = useMemo(() => searchProducts(products, query, [productId, ...lines.map((line) => line.productId)]), [products, query, productId, lines]);
  const outputMatches = useMemo(() => searchProducts(products, outputQuery, lines.map((line) => line.productId)), [products, outputQuery, lines]);
  const yieldCount = Number(yieldQty);
  const batchCost = round2(
    lines.reduce((sum, line) => {
      const quantity = Number(line.qty);
      const waste = Number(line.wastePercent);
      if (!Number.isFinite(quantity) || quantity <= 0) return sum;
      const percent = Number.isFinite(waste) && waste > 0 ? waste : 0;
      return sum + round2(quantity * (1 + percent / 100) * line.cost);
    }, 0),
  );

  function addIngredient(product: Product) {
    setLines((current) => [
      ...current,
      { productId: product.id, name: product.name, code: product.code, unit: product.unit, cost: product.cost, qty: "1", wastePercent: "0" },
    ]);
    setQuery("");
    setMessage(null);
  }

  async function save() {
    const parsed = lines.map((line) => ({
      productId: line.productId,
      qty: Number(line.qty),
      wastePercent: Number(line.wastePercent || 0),
    }));
    if (!name.trim() || !productId || !Number.isFinite(yieldCount) || yieldCount <= 0 || !parsed.length) {
      setMessage(t("couldNotSaveRecipe"));
      return;
    }
    setPending(true);
    const body = { name: name.trim(), productId, yieldQty: yieldCount, notes: notes.trim() || null, lines: parsed };
    try {
      if (documentId) await updateRecipe(documentId, body);
      else await createRecipe(body);
      await refresh();
      router.push("/production/recipes");
      router.refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t("couldNotSaveRecipe"));
      setPending(false);
    }
  }

  if (!ready && !message) return <p>{t("loadingForm")}</p>;
  const title = documentId ? t("editRecipe") : t("createRecipe");

  return (
    <div>
      <PageHeading crumb={t("listRecipes")} crumbHref="/production/recipes" title={title} />
      <section className="rounded-md border border-[#e6e8ef] bg-white p-4 sm:p-5">
        <p className="mb-4 text-sm text-zinc-500">{t("productionStockHint")}</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <label className="block">
            <FieldLabel required>{t("recipeName")}</FieldLabel>
            <input value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} />
          </label>
          <label className="block">
            <FieldLabel required>{t("yieldPerBatch")}</FieldLabel>
            <input type="number" min="0.01" step="0.01" value={yieldQty} onChange={(event) => setYieldQty(event.target.value)} className={fieldClass} />
          </label>
        </div>
        <div className="relative mt-4">
          <FieldLabel required>{t("finishedProduct")}</FieldLabel>
          <input
            value={outputQuery}
            onChange={(event) => {
              setOutputQuery(event.target.value);
              setProductId("");
            }}
            placeholder={t("scanSearchProduct")}
            className={fieldClass}
          />
          {outputMatches.length && !productId ? (
            <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-[#e4e6ee] bg-white shadow-lg">
              {outputMatches.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setProductId(product.id);
                      setOutputQuery(product.name);
                      setLines((current) => current.filter((line) => line.productId !== product.id));
                    }}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-[#f7f8fb]"
                  >
                    <span>
                      {product.name} <span className="text-zinc-400">{product.code}</span>
                    </span>
                    <span className="text-zinc-400">{money(product.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="relative mt-5">
          <FieldLabel>{t("ingredient")}</FieldLabel>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("scanSearchProduct")} className={fieldClass} />
          {matches.length ? (
            <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-[#e4e6ee] bg-white shadow-lg">
              {matches.map((product) => (
                <li key={product.id}>
                  <button type="button" onClick={() => addIngredient(product)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-[#f7f8fb]">
                    <span>
                      {product.name} <span className="text-zinc-400">{product.code}</span>
                    </span>
                    <span className="text-zinc-400">{money(product.cost)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="bg-[#d5d8e0] text-zinc-700">
                <th className="px-3 py-2.5 font-medium">{t("ingredient")}</th>
                <th className="px-3 py-2.5 font-medium">{t("qtyPerBatch")}</th>
                <th className="px-3 py-2.5 font-medium">{t("wastePercent")}</th>
                <th className="px-3 py-2.5 font-medium">{t("unitCost")}</th>
                <th className="w-10 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-3 text-zinc-500">
                    {t("noDataAvailable")}
                  </td>
                </tr>
              ) : (
                lines.map((line) => (
                  <tr key={line.productId} className="border-b border-[#f0f1f5]">
                    <td className="px-3 py-2">
                      {line.name} <span className="text-zinc-400">{line.code}</span>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={line.qty}
                        onChange={(event) => setLines((current) => current.map((item) => (item.productId === line.productId ? { ...item, qty: event.target.value } : item)))}
                        className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={line.wastePercent}
                        onChange={(event) =>
                          setLines((current) => current.map((item) => (item.productId === line.productId ? { ...item, wastePercent: event.target.value } : item)))
                        }
                        className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                      />
                    </td>
                    <td className="px-3 py-2">{money(line.cost)}</td>
                    <td className="px-3 py-2 text-right">
                      <button type="button" onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))} className="text-sm text-rose-500">
                        {t("remove")}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Stat label={t("totalCost")} value={money(batchCost)} />
          <Stat label={t("unitPrice")} value={money(output?.price ?? 0)} />
          <Stat label={t("totalPrice")} value={money(round2((output?.price ?? 0) * (Number.isFinite(yieldCount) ? yieldCount : 0)))} />
        </div>
        <label className="mt-4 block">
          <FieldLabel>{t("note")}</FieldLabel>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} className="w-full rounded-md border border-[#e4e6ee] bg-[#f7f8fb] px-3 py-2 text-sm outline-none focus:border-[var(--theme)]" />
        </label>
        {message ? <p className="mt-3 text-sm text-rose-500">{message}</p> : null}
        <button type="button" disabled={pending} onClick={save} className="mt-4 rounded-md bg-[var(--theme)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? t("saving") : t("submit")}
        </button>
      </section>
    </div>
  );
}

export function ProductionReport() {
  const access = useAccess();
  const { t } = useAppearance();
  const [from, setFrom] = useState(yearStart);
  const [to, setTo] = useState(todayInput);
  const [warehouseId, setWarehouseId] = useState("");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const report = useProductionReport({ from, to, warehouseId: warehouseId || undefined });
  const rows = (report.data?.rows ?? []).filter((row) =>
    access.canSeeRecord({ module: "production", warehouseId: row.warehouseId, createdById: row.createdById }),
  );
  const totals = rows.reduce(
    (sum, row) => ({
      goodQty: round2(sum.goodQty + row.goodQty),
      outputWasteQty: round2(sum.outputWasteQty + row.outputWasteQty),
      totalCost: round2(sum.totalCost + row.totalCost),
      totalPrice: round2(sum.totalPrice + row.totalPrice),
      wasteCost: round2(sum.wasteCost + row.wasteCost),
    }),
    { goodQty: 0, outputWasteQty: 0, totalCost: 0, totalPrice: 0, wasteCost: 0 },
  );
  const headers = [t("date"), t("reference"), t("recipeFormula"), t("product"), t("goodQty"), t("outputWaste"), t("unitCost"), t("totalCost"), t("unitPrice"), t("totalPrice"), t("margin")];

  useEffect(() => {
    cachedWarehouses()
      .then(setWarehouses)
      .catch(() => setWarehouses([]));
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-[#2c2c2c]">{t("productionReport")}</h1>
      <div className="grid gap-3 lg:grid-cols-[1fr_220px] lg:items-end">
        <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
        <label className="block text-xs text-zinc-500 sm:text-sm">
          {t("warehouse")}
          <select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} className={`${fieldClass} mt-1`}>
            <option value="">{t("all")}</option>
            {warehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id)).map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {report.error ? <p className="text-sm text-rose-500">{errorText(report.error, t("couldNotLoadProduction"))}</p> : null}
      <DataTable
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.reference} ${row.recipeName} ${row.productName}`}
        empty={t("noProductionsYet")}
        columns={[
          { id: "date", header: t("date"), sortable: true, sortValue: (row) => row.date, cell: (row) => row.date },
          {
            id: "reference",
            header: t("reference"),
            cell: (row) => (
              <Link href={`/production/${row.id}`} className="font-medium text-[var(--theme)]">
                {row.reference}
              </Link>
            ),
          },
          { id: "recipe", header: t("recipeFormula"), cell: (row) => row.recipeName },
          { id: "product", header: t("product"), cell: (row) => row.productName },
          { id: "good", header: t("goodQty"), sortable: true, sortValue: (row) => row.goodQty, cell: (row) => qtyText(row.goodQty) },
          { id: "waste", header: t("outputWaste"), sortable: true, sortValue: (row) => row.outputWasteQty, cell: (row) => qtyText(row.outputWasteQty) },
          { id: "unitCost", header: t("unitCost"), sortable: true, sortValue: (row) => row.unitCost, cell: (row) => money(row.unitCost) },
          { id: "cost", header: t("totalCost"), sortable: true, sortValue: (row) => row.totalCost, cell: (row) => money(row.totalCost) },
          { id: "unitPrice", header: t("unitPrice"), sortable: true, sortValue: (row) => row.unitPrice, cell: (row) => money(row.unitPrice) },
          { id: "price", header: t("totalPrice"), sortable: true, sortValue: (row) => row.totalPrice, cell: (row) => money(row.totalPrice) },
          { id: "margin", header: t("margin"), sortable: true, sortValue: (row) => row.margin, cell: (row) => money(row.margin) },
        ]}
        toolbar={(filtered) => (
          <>
            <ToolbarButton
              tone="green"
              onClick={() =>
                printTable(
                  t("productionReport"),
                  headers,
                  filtered.map((row) => [
                    row.date,
                    row.reference,
                    row.recipeName,
                    row.productName,
                    qtyText(row.goodQty),
                    qtyText(row.outputWasteQty),
                    money(row.unitCost),
                    money(row.totalCost),
                    money(row.unitPrice),
                    money(row.totalPrice),
                    money(row.margin),
                  ]),
                )
              }
            >
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton
              tone="red"
              onClick={() =>
                downloadExcel(
                  "production-report.xls",
                  headers,
                  filtered.map((row) => [
                    row.date,
                    row.reference,
                    row.recipeName,
                    row.productName,
                    qtyText(row.goodQty),
                    qtyText(row.outputWasteQty),
                    money(row.unitCost),
                    money(row.totalCost),
                    money(row.unitPrice),
                    money(row.totalPrice),
                    money(row.margin),
                  ]),
                )
              }
            >
              <FileIcon /> {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label={t("goodQty")} value={qtyText(totals.goodQty)} />
        <Stat label={t("outputWaste")} value={qtyText(totals.outputWasteQty)} />
        <Stat label={t("wasteCost")} value={money(totals.wasteCost)} />
        <Stat label={t("totalCost")} value={money(totals.totalCost)} />
        <Stat label={t("totalPrice")} value={money(totals.totalPrice)} />
        <Stat label={t("margin")} value={money(round2(totals.totalPrice - totals.totalCost))} />
      </div>
    </div>
  );
}

function searchProducts(products: Product[], query: string, exclude: string[]) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const skipped = new Set(exclude.filter(Boolean));
  return products
    .filter((product) => !skipped.has(product.id) && [product.name, product.code, product.genericName].filter(Boolean).join(" ").toLowerCase().includes(needle))
    .slice(0, 8);
}

function PageHeading({ title, crumb, crumbHref }: { title: string; crumb: string; crumbHref: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <h1 className="text-xl font-semibold text-[#2c2c2c]">{title}</h1>
      <p className="text-sm text-zinc-400">
        <Link href={crumbHref} className="hover:text-[var(--theme)]">
          {crumb}
        </Link>
        <span className="mx-2 text-zinc-300">|</span>
        <span>{title}</span>
      </p>
    </div>
  );
}

function FieldLabel({ children, required }: { children: string; required?: boolean }) {
  return (
    <span className="mb-1.5 block text-sm font-medium text-zinc-700">
      {children}
      {required ? <span className="text-rose-500"> *</span> : null}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-[#e6e8ef] bg-white px-3 py-2">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="text-sm font-semibold text-[#2c2c2c]">{value}</p>
    </div>
  );
}
