"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { confirmAction } from "@/components/confirm-dialog";
import { CloseIcon, DataTable, FileIcon, FilterIcon, PlusIcon, RowMenu, ToolbarButton, ToolbarLink } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import {
  Product,
  StockAdjustment,
  Warehouse,
  createAdjustment,
  deleteAdjustment,
  getAdjustment,
  getProducts,
    nextAdjustmentReference,
  updateAdjustment,
} from "@/lib/api";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { cachedWarehouses, errorText, queryKeys, useAdjustments, useInvalidate, useWarehouses } from "@/lib/queries";

type DraftLine = {
  productId: string;
  name: string;
  code: string;
  systemQty: number;
  actualQty: number;
};

const fieldClass = "h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm text-[#222] outline-none focus:border-[var(--theme)]";

const emptyAdjustmentFilter = { warehouseId: "", from: "", to: "" };

export function AdjustmentList() {
  const access = useAccess();
  const { t } = useAppearance();
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(emptyAdjustmentFilter);
  const [applied, setApplied] = useState(emptyAdjustmentFilter);
  const adjustmentsQuery = useAdjustments({
    warehouseId: applied.warehouseId || undefined,
    from: applied.from || undefined,
    to: applied.to || undefined,
  });
  const warehousesQuery = useWarehouses();
  const refresh = useInvalidate(queryKeys.adjustments, queryKeys.products);
  const rows = (adjustmentsQuery.data ?? []).filter((row) =>
    access.canSeeRecord({ module: "adjustment", warehouseId: row.warehouseId, createdById: row.createdById }),
  );
  const warehouses = (warehousesQuery.data ?? []).filter((warehouse) => access.allowsWarehouse(warehouse.id));
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? errorText(adjustmentsQuery.error, t("couldNotLoadAdjustments"));

  async function onDelete(row: StockAdjustment) {
    if (
      !(await confirmAction(`${t("delete")} ${row.reference}? ${t("deleteAdjustmentStockHint")}`, {
        title: t("deleteAdjustmentTitle"),
        confirmLabel: t("delete"),
      }))
    )
      return;
    try {
      await deleteAdjustment(row.id);
      await refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("couldNotDeleteAdjustment"));
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <FilterDrawer
        open={filterOpen}
        title={t("filterAdjustments")}
        onClose={() => setFilterOpen(false)}
        onFilter={() => {
          setApplied(draft);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraft(emptyAdjustmentFilter);
          setApplied(emptyAdjustmentFilter);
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
        searchText={(row) => `${row.reference} ${row.warehouseName} ${row.notes ?? ""}`}
        empty={t("noAdjustmentsYet")}
        columns={[
          {
            id: "date",
            header: t("date"),
            sortable: true,
            sortValue: (row) => row.createdAt,
            cell: (row) => row.createdAt.slice(0, 10),
          },
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (row) => row.reference,
            cell: (row) => (
              <Link href={`/adjustment/${row.id}`} className="font-medium text-[var(--theme)]">
                {row.reference}
              </Link>
            ),
          },
          {
            id: "warehouse",
            header: t("warehouse"),
            sortable: true,
            sortValue: (row) => row.warehouseName,
            cell: (row) => row.warehouseName,
          },
          {
            id: "added",
            header: t("added"),
            sortable: true,
            sortValue: (row) => row.added,
            cell: (row) => <span className="text-[#1f9d55]">+{row.added.toFixed(2)}</span>,
          },
          {
            id: "reduced",
            header: t("reduced"),
            sortable: true,
            sortValue: (row) => row.reduced,
            cell: (row) => <span className="text-[#ef5350]">-{row.reduced.toFixed(2)}</span>,
          },
          {
            id: "action",
            header: t("action"),
            cell: (row) => (
              <RowMenu
                items={[
                  ...(access.can("adjustment", "edit") ? [{ label: t("edit"), href: `/adjustment/${row.id}/edit` }] : []),
                  ...(access.can("adjustment", "delete") ? [{ label: t("delete"), danger: true, onClick: () => onDelete(row) }] : []),
                  ...(access.can("adjustment", "view") ? [{ label: t("viewDetail"), href: `/adjustment/${row.id}` }] : []),
                  { label: t("downloadPdf"), onClick: () => downloadAdjustment(row) },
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
                  t("adjustment"),
                  [t("date"), t("reference"), t("warehouse"), t("added"), t("reduced")],
                  filtered.map((row) => [row.createdAt.slice(0, 10), row.reference, row.warehouseName, row.added.toFixed(2), row.reduced.toFixed(2)]),
                )
              }
            >
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton
              tone="red"
              onClick={() =>
                downloadExcel(
                  "adjustments.xls",
                  [t("date"), t("reference"), t("warehouse"), t("added"), t("reduced")],
                  filtered.map((row) => [row.createdAt.slice(0, 10), row.reference, row.warehouseName, row.added.toFixed(2), row.reduced.toFixed(2)]),
                )
              }
            >
              <FileIcon /> {t("excel")}
            </ToolbarButton>
            {access.can("adjustment", "create") ? (
              <ToolbarLink tone="purpleSolid" href="/adjustment/new">
                <PlusIcon /> {t("create")}
              </ToolbarLink>
            ) : null}
          </>
        )}
      />
    </div>
  );
}

function downloadAdjustment(row: StockAdjustment) {
  printTable(
    row.reference,
    ["Product", "Code", "System", "Actual", "Difference"],
    row.lines.map((line) => [line.productName, line.productCode, line.systemQty.toFixed(2), line.actualQty.toFixed(2), line.difference.toFixed(2)]),
  );
}

export function AdjustmentForm({ documentId }: { documentId?: string }) {
  const access = useAccess();
  const { t } = useAppearance();
  const router = useRouter();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [reference, setReference] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(todayInput);
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [owned, setOwned] = useState<StockAdjustment | null>(null);

  useEffect(() => {
    Promise.all([cachedWarehouses(), getProducts(), documentId ? getAdjustment(documentId) : nextAdjustmentReference()])
      .then(([warehouseRows, productRows, extra]) => {
        setWarehouses(warehouseRows);
        setProducts(productRows);
        if (documentId) {
          const existing = extra as StockAdjustment;
          setOwned(existing);
          setReference(existing.reference);
          setWarehouseId(existing.warehouseId);
          setDate(existing.createdAt.slice(0, 10));
          setNotes(existing.notes ?? "");
          setLines(
            existing.lines.map((line) => {
              const product = productRows.find((item) => item.id === line.productId);
              const systemQty = product?.stocks.find((stock) => stock.warehouseId === existing.warehouseId)?.qty ?? line.systemQty;
              return {
                productId: line.productId,
                name: line.productName,
                code: line.productCode,
                systemQty,
                actualQty: line.actualQty,
              };
            }),
          );
        } else {
          setWarehouseId(warehouseRows[0]?.id ?? "");
          setReference(extra.reference);
        }
        setReady(true);
      })
      .catch((cause: unknown) => setMessage(cause instanceof Error ? cause.message : "Could not load the adjustment form"));
  }, [documentId]);

  useEffect(() => {
    setLines((current) =>
      current.map((line) => {
        const product = products.find((item) => item.id === line.productId);
        const systemQty = product?.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
        const unchanged = Math.abs(line.actualQty - line.systemQty) < 0.001;
        return { ...line, systemQty, actualQty: unchanged ? systemQty : line.actualQty };
      }),
    );
  }, [warehouseId, products]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return products
      .filter((product) => [product.name, product.code, product.genericName].filter(Boolean).join(" ").toLowerCase().includes(needle))
      .slice(0, 8);
  }, [products, query]);

  function systemQty(product: Product) {
    return product.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
  }

  function addProduct(product: Product) {
    if (lines.some((line) => line.productId === product.id)) {
      setMessage(`${product.name} is already on this adjustment.`);
      return;
    }
    const qty = systemQty(product);
    setMessage(null);
    setLines((current) => [...current, { productId: product.id, name: product.name, code: product.code, systemQty: qty, actualQty: qty }]);
    setQuery("");
  }

  async function save() {
    const changed = lines.filter((line) => Math.abs(line.actualQty - line.systemQty) > 0.001);
    if (!warehouseId) {
      setMessage("Choose a warehouse.");
      return;
    }
    if (!changed.length) {
      setMessage("Enter a counted quantity that is different from the system quantity.");
      return;
    }
    setPending(true);
    try {
      const body = {
        warehouseId,
        notes: notes.trim() || null,
        date,
        lines: changed.map((line) => ({ productId: line.productId, actualQty: line.actualQty })),
      };
      if (documentId) await updateAdjustment(documentId, body);
      else await createAdjustment(body);
      router.push("/adjustment");
      router.refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not save the adjustment");
      setPending(false);
    }
  }

  if (!ready && !message) return <p>{t("loadingForm")}</p>;
  if (documentId && owned && access.ready && !access.canSeeRecord({ module: "adjustment", warehouseId: owned.warehouseId, createdById: owned.createdById })) {
    return <NotAuthorized />;
  }

  const title = documentId ? t("editAdjustment") : t("createAdjustment");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-xl font-semibold text-[#2c2c2c]">{title}</h1>
        <p className="text-sm text-zinc-400">
          <Link href="/adjustment" className="hover:text-[var(--theme)]">
            {t("allAdjustments")}
          </Link>
          <span className="mx-2 text-zinc-300">|</span>
          <span>{title}</span>
        </p>
      </div>
      <section className="rounded-md border border-[#e6e8ef] bg-white p-4 sm:p-5">
        <div className="grid gap-4 lg:grid-cols-2">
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
            <FieldLabel required>{t("date")}</FieldLabel>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required className={fieldClass} />
          </label>
        </div>
        <div className="relative mt-5">
          <FieldLabel>{t("product")}</FieldLabel>
          <div className="flex h-11 items-center gap-2 rounded-md bg-[#f3f4f7] px-3">
            <SearchIcon />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("scanSearchProduct")}
              className="h-full w-full bg-transparent text-sm outline-none placeholder:text-zinc-400"
            />
          </div>
          {matches.length ? (
            <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-[#e4e6ee] bg-white shadow-lg">
              {matches.map((product) => (
                <li key={product.id}>
                  <button type="button" onClick={() => addProduct(product)} className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-[#f7f8fb]">
                    <span className="min-w-0 break-words">
                      {product.name} <span className="ml-2 text-zinc-400">{product.code}</span>
                    </span>
                    <span className="text-zinc-400">Stock {systemQty(product).toFixed(2)}</span>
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
                <th className="px-3 py-2.5 font-medium">#</th>
                <th className="px-3 py-2.5 font-medium">{t("codeProduct")}</th>
                <th className="px-3 py-2.5 font-medium">{t("product")}</th>
                <th className="px-3 py-2.5 font-medium">{t("stock")}</th>
                <th className="px-3 py-2.5 font-medium">{t("qty")}</th>
                <th className="px-3 py-2.5 font-medium">{t("type")}</th>
                <th className="w-10 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-3 text-zinc-500">
                    {t("noDataAvailable")}
                  </td>
                </tr>
              ) : (
                lines.map((line, index) => {
                  const difference = Math.round((line.actualQty - line.systemQty) * 100) / 100;
                  const type = difference < -0.001 ? "Subtraction" : "Addition";
                  return (
                    <tr key={line.productId} className="border-b border-[#f0f1f5]">
                      <td className="px-3 py-2">{index + 1}</td>
                      <td className="px-3 py-2">{line.code}</td>
                      <td className="px-3 py-2">{line.name}</td>
                      <td className="px-3 py-2">{line.systemQty.toFixed(2)}</td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.actualQty}
                          onChange={(event) => {
                            const actualQty = Number(event.target.value);
                            setLines((current) => current.map((item) => (item.productId === line.productId ? { ...item, actualQty } : item)));
                          }}
                          className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={type}
                          onChange={(event) => {
                            const next = event.target.value;
                            setLines((current) =>
                              current.map((item) => {
                                if (item.productId !== line.productId) return item;
                                const gap = Math.abs(item.actualQty - item.systemQty);
                                const actualQty = next === "Subtraction" ? Math.max(item.systemQty - (gap || 1), 0) : item.systemQty + (gap || 1);
                                return { ...item, actualQty };
                              }),
                            );
                          }}
                          className="h-9 rounded-md border border-[#e4e6ee] bg-white px-2"
                        >
                          <option value="Addition">{t("addition")}</option>
                          <option value="Subtraction">{t("subtraction")}</option>
                        </select>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          aria-label={t("remove")}
                          onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))}
                          className="text-zinc-400 hover:text-rose-500"
                        >
                          <CloseIcon />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <label className="mt-4 block">
          <FieldLabel>{t("note")}</FieldLabel>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={3}
            placeholder={t("notePlaceholder")}
            className="w-full rounded-md border border-[#e4e6ee] bg-[#f7f8fb] px-3 py-2 text-sm outline-none focus:border-[var(--theme)]"
          />
        </label>
        {message ? <p className="mt-3 text-sm text-rose-500">{message}</p> : null}
        <button
          type="button"
          disabled={pending}
          onClick={save}
          className="mt-4 rounded-md bg-[var(--theme)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? t("saving") : t("submit")}
        </button>
      </section>
    </div>
  );
}

export function AdjustmentDetail({ id }: { id: string }) {
  const access = useAccess();
  const { t } = useAppearance();
  const [row, setRow] = useState<StockAdjustment | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAdjustment(id)
      .then(setRow)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load this adjustment"));
  }, [id]);

  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!row || !access.ready) return <p>{t("loading")}</p>;
  if (!access.canSeeRecord({ module: "adjustment", warehouseId: row.warehouseId, createdById: row.createdById })) return <NotAuthorized />;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 sm:p-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm text-zinc-400">{t("adjustment")}</p>
            <h1 className="text-xl font-semibold text-zinc-800">{row.reference}</h1>
          </div>
          <ToolbarLink tone="green" href="/adjustment">
            {t("back")}
          </ToolbarLink>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Field label={t("warehouse")} value={row.warehouseName} />
          <Field label={t("date")} value={row.createdAt.slice(0, 10)} />
          <Field label={t("added")} value={`+${row.added.toFixed(2)}`} />
          <Field label={t("reduced")} value={`-${row.reduced.toFixed(2)}`} />
          <Field label={t("description")} value={row.notes || "—"} />
        </dl>
      </section>
      <DataTable
        title={t("products")}
        rows={row.lines}
        getRowId={(line) => line.productId}
        searchText={(line) => `${line.productName} ${line.productCode}`}
        columns={[
          { id: "code", header: t("code"), cell: (line) => line.productCode },
          { id: "name", header: t("product"), cell: (line) => line.productName },
          { id: "system", header: t("system"), cell: (line) => line.systemQty.toFixed(2) },
          { id: "actual", header: t("actual"), cell: (line) => line.actualQty.toFixed(2) },
          { id: "change", header: t("balanceLabel"), cell: (line) => <Balance systemQty={line.systemQty} actualQty={line.actualQty} /> },
        ]}
      />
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

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="11" cy="11" r="6" />
      <path d="M16 16l4 4" />
    </svg>
  );
}

function todayInput() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function Balance({ systemQty, actualQty }: { systemQty: number; actualQty: number }) {
  const { t } = useAppearance();
  const difference = Math.round((actualQty - systemQty) * 100) / 100;
  if (!Number.isFinite(difference) || Math.abs(difference) < 0.001) return <span className="text-zinc-400">{t("balanced")}</span>;
  if (difference > 0) {
    return (
      <span className="font-medium text-[#1f9d55]">{t("addDifference").replace("{qty}", difference.toFixed(2))}</span>
    );
  }
  return (
    <span className="font-medium text-[#ef5350]">
      {t("reduceDifference").replace("{qty}", Math.abs(difference).toFixed(2))}
    </span>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-zinc-700">{value}</dd>
    </div>
  );
}
