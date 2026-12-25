"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { confirmAction } from "@/components/confirm-dialog";
import { CloseIcon, DataTable, FileIcon, FilterIcon, PlusIcon, RowMenu, ToolbarButton, ToolbarLink } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import { SearchSelect } from "@/components/search-select";
import {
  Person,
  Product,
  Quotation,
  QuotationStatus,
  Warehouse,
  createPerson,
  createQuotation,
  deleteQuotation,
    getPeople,
  getProducts,
  getQuotation,
    money,
  nextQuotationReference,
  updateQuotation,
  updateQuotationStatus,
} from "@/lib/api";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { saveSaleDraft } from "@/lib/sale-draft";
import { cachedWarehouses, cachedCompanySettings, errorText, queryKeys, useInvalidate, usePeople, useQuotations, useWarehouses, forget } from "@/lib/queries";

type DraftLine = {
  productId: string;
  name: string;
  code: string;
  qty: number;
  unitPrice: number;
  discount: number;
};

const fieldClass = "mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-[#222] outline-none focus:border-[#b9cdfb]";
function quotationStatusLabel(t: (key: string) => string, status: QuotationStatus) {
  if (status === "draft") return t("quotationStatusDraft");
  if (status === "sent") return t("quotationStatusSent");
  if (status === "accepted") return t("quotationStatusAccepted");
  return t("quotationStatusCancelled");
}

const emptyQuotationFilter = { partyId: "", warehouseId: "", status: "" as "" | QuotationStatus, from: "", to: "" };

export function QuotationList() {
  const access = useAccess();
  const { t } = useAppearance();
  const router = useRouter();
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(emptyQuotationFilter);
  const [applied, setApplied] = useState(emptyQuotationFilter);
  const quotationsQuery = useQuotations({
    partyId: applied.partyId || undefined,
    warehouseId: applied.warehouseId || undefined,
    status: applied.status || undefined,
    from: applied.from || undefined,
    to: applied.to || undefined,
  });
  const peopleQuery = usePeople("customer");
  const warehousesQuery = useWarehouses();
  const refresh = useInvalidate(queryKeys.quotations);
  const rows = (quotationsQuery.data ?? []).filter((row) =>
    access.canSeeRecord({ module: "quotations", warehouseId: row.warehouseId, createdById: row.createdById }),
  );
  const warehouses = (warehousesQuery.data ?? []).filter((warehouse) => access.allowsWarehouse(warehouse.id));
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? errorText(quotationsQuery.error, t("couldNotLoadQuotations"));

  async function onDelete(row: Quotation) {
    if (!(await confirmAction(`${t("delete")} ${row.reference}?`, { title: t("deleteQuotationTitle"), confirmLabel: t("delete") }))) return;
    try {
      await deleteQuotation(row.id);
      await refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("couldNotDeleteDocument"));
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <FilterDrawer
        open={filterOpen}
        title={t("filterQuotations")}
        onClose={() => setFilterOpen(false)}
        onFilter={() => {
          setApplied(draft);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraft(emptyQuotationFilter);
          setApplied(emptyQuotationFilter);
        }}
      >
        <SearchSelect
          label={t("customer")}
          value={draft.partyId}
          onChange={(partyId) => setDraft({ ...draft, partyId })}
          options={(peopleQuery.data ?? []).map((person) => ({ value: person.id, label: person.name }))}
          placeholder={t("chooseCustomer")}
          emptyLabel={t("all")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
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
          {t("status")}
          <select
            value={draft.status}
            onChange={(event) => setDraft({ ...draft, status: event.target.value as "" | QuotationStatus })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            <option value="draft">{t("quotationStatusDraft")}</option>
            <option value="sent">{t("quotationStatusSent")}</option>
            <option value="accepted">{t("quotationStatusAccepted")}</option>
            <option value="cancelled">{t("quotationStatusCancelled")}</option>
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
        searchText={(row) => `${row.reference} ${row.partyName} ${row.warehouseName} ${row.status}`}
        empty={t("noQuotationsYet")}
        columns={[
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (row) => row.reference,
            cell: (row) => (
              <Link href={`/quotations/${row.id}`} className="font-medium text-[var(--theme)]">
                {row.reference}
              </Link>
            ),
          },
          {
            id: "customer",
            header: t("customer"),
            sortable: true,
            sortValue: (row) => row.partyName,
            cell: (row) => row.partyName,
          },
          {
            id: "warehouse",
            header: t("warehouse"),
            sortable: true,
            sortValue: (row) => row.warehouseName,
            cell: (row) => row.warehouseName,
          },
          {
            id: "status",
            header: t("status"),
            sortable: true,
            sortValue: (row) => row.status,
            cell: (row) => <StatusText status={row.status} label={quotationStatusLabel(t, row.status)} />,
          },
          {
            id: "total",
            header: t("grandTotal"),
            sortable: true,
            sortValue: (row) => row.grandTotal,
            cell: (row) => row.grandTotal.toFixed(2),
          },
          {
            id: "action",
            header: t("action"),
            cell: (row) => (
              <RowMenu
                items={[
                  ...(access.can("quotations", "edit") ? [{ label: t("edit"), href: `/quotations/${row.id}/edit` }] : []),
                  ...(access.can("quotations", "delete") ? [{ label: t("delete"), danger: true, onClick: () => onDelete(row) }] : []),
                  ...(access.can("quotations", "view") ? [{ label: t("viewDetail"), href: `/quotations/${row.id}` }] : []),
                  ...(access.can("sales", "create")
                    ? [{
                    label: t("createSaleFromQuotation"),
                    onClick: () => {
                      saveSaleDraft({
                        partyId: row.partyId,
                        warehouseId: row.warehouseId,
                        discount: row.discount,
                        lines: row.lines.map((line) => ({
                          productId: line.productId,
                          name: line.productName,
                          code: line.productCode,
                          qty: line.qty,
                          unitPrice: line.unitPrice,
                          discount: line.discount ?? 0,
                        })),
                      });
                      router.push("/sales/new");
                    },
                  }]
                    : []),
                  { label: t("downloadPdf"), onClick: () => downloadQuotation(row, t) },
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
                  t("quotations"),
                  [t("reference"), t("customer"), t("warehouse"), t("status"), t("grandTotal")],
                  filtered.map((row) => [
                    row.reference,
                    row.partyName,
                    row.warehouseName,
                    quotationStatusLabel(t, row.status),
                    row.grandTotal.toFixed(2),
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
                  "quotations.xls",
                  [t("reference"), t("customer"), t("warehouse"), t("status"), t("grandTotal")],
                  filtered.map((row) => [
                    row.reference,
                    row.partyName,
                    row.warehouseName,
                    quotationStatusLabel(t, row.status),
                    row.grandTotal.toFixed(2),
                  ]),
                )
              }
            >
              <FileIcon /> {t("excel")}
            </ToolbarButton>
            {access.can("quotations", "create") ? (
              <ToolbarLink tone="purpleSolid" href="/quotations/new">
                <PlusIcon /> {t("create")}
              </ToolbarLink>
            ) : null}
          </>
        )}
      />
    </div>
  );
}

function downloadQuotation(row: Quotation, t: (key: string) => string) {
  printTable(
    row.reference,
    [t("product"), t("code"), t("quantity"), t("price"), t("discount"), t("total")],
    [
      ...row.lines.map((line) => [
        line.productName,
        line.productCode,
        line.qty.toFixed(2),
        line.unitPrice.toFixed(2),
        (line.discount ?? 0).toFixed(2),
        line.lineTotal.toFixed(2),
      ]),
      ["", "", "", "", t("totalDiscount"), row.discount.toFixed(2)],
      ["", "", "", "", t("grandTotal"), row.grandTotal.toFixed(2)],
    ],
  );
}

export function QuotationForm({ documentId }: { documentId?: string }) {
  const access = useAccess();
  const { t } = useAppearance();
  const router = useRouter();
  const [customers, setCustomers] = useState<Person[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [reference, setReference] = useState("");
  const [partyId, setPartyId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [discount, setDiscount] = useState(0);
  const [charges, setCharges] = useState(true);
  const [validUntil, setValidUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [customerOpen, setCustomerOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [owned, setOwned] = useState<Quotation | null>(null);

  useEffect(() => {
    Promise.all([
      getPeople("customer"),
      cachedWarehouses(),
      getProducts(),
      documentId ? getQuotation(documentId) : nextQuotationReference(),
      cachedCompanySettings().catch(() => null),
    ])
      .then(([people, warehouseRows, productRows, extra, company]) => {
        const useCharges = company?.taxDiscountEnabled !== false;
        setCharges(useCharges);
        setCustomers(people);
        setWarehouses(warehouseRows);
        setProducts(productRows);
        if (documentId) {
          const existing = extra as Quotation;
          setOwned(existing);
          setReference(existing.reference);
          setPartyId(existing.partyId);
          setWarehouseId(existing.warehouseId);
          setDiscount(existing.discount);
          setValidUntil(existing.validUntil ?? "");
          setNotes(existing.notes ?? "");
          setLines(
            existing.lines.map((line) => ({
              productId: line.productId,
              name: line.productName,
              code: line.productCode,
              qty: line.qty,
              unitPrice: line.unitPrice,
              discount: line.discount ?? 0,
            })),
          );
        } else {
          setPartyId(people.find((person) => person.id === company?.defaultCustomerId)?.id ?? people[0]?.id ?? "");
          setWarehouseId(warehouseRows.find((warehouse) => warehouse.id === company?.defaultWarehouseId)?.id ?? warehouseRows[0]?.id ?? "");
          setReference(extra.reference);
        }
        setReady(true);
      })
      .catch((cause: unknown) => setMessage(cause instanceof Error ? cause.message : t("couldNotLoadForm")));
  }, [documentId, t]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return products
      .filter((product) => [product.name, product.code, product.genericName].filter(Boolean).join(" ").toLowerCase().includes(needle))
      .slice(0, 8);
  }, [products, query]);

  const subtotal = round2(lines.reduce((sum, line) => sum + lineNet(line).net, 0));
  const safeDiscount = charges ? Math.min(Math.max(discount, 0), subtotal) : 0;
  const grandTotal = round2(subtotal - safeDiscount);

  function addProduct(product: Product) {
    if (lines.some((line) => line.productId === product.id)) {
      setLines((current) => current.map((line) => (line.productId === product.id ? { ...line, qty: round2(line.qty + 1) } : line)));
    } else {
      setLines((current) => [
        ...current,
        { productId: product.id, name: product.name, code: product.code, qty: 1, unitPrice: product.price, discount: 0 },
      ]);
    }
    setQuery("");
    setMessage(null);
  }

  async function addCustomer() {
    const name = customerName.trim();
    if (!name) {
      setMessage(t("enterCustomerName"));
      return;
    }
    try {
      const person = await createPerson({ role: "customer", name, phone: null, email: null });
      setCustomers((current) => [...current, person]);
      forget(["people"]);
      setPartyId(person.id);
      setCustomerName("");
      setCustomerOpen(false);
      setMessage(null);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t("couldNotAddCustomer"));
    }
  }

  async function save() {
    if (!partyId) {
      setMessage(t("chooseCustomer"));
      return;
    }
    if (!warehouseId) {
      setMessage(t("chooseWarehouse"));
      return;
    }
    if (!lines.length) {
      setMessage(t("addAtLeastOneProduct"));
      return;
    }
    setPending(true);
    try {
      const body = {
        partyId,
        warehouseId,
        discount: safeDiscount,
        notes: notes.trim() || null,
        validUntil: validUntil || null,
        lines: lines.map((line) => ({
          productId: line.productId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          discount: lineNet(line).cut,
        })),
      };
      if (documentId) await updateQuotation(documentId, body);
      else await createQuotation(body);
      router.push("/quotations");
      router.refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t("couldNotSave"));
      setPending(false);
    }
  }

  if (!ready && !message) return <p>{t("loadingForm")}</p>;
  if (documentId && owned && access.ready && !access.canSeeRecord({ module: "quotations", warehouseId: owned.warehouseId, createdById: owned.createdById })) {
    return <NotAuthorized />;
  }

  const title = documentId ? t("editQuotation") : t("createQuotation");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-xl font-semibold text-[#2c2c2c]">{title}</h1>
        <p className="text-sm text-zinc-400">
          <Link href="/quotations" className="hover:text-[var(--theme)]">
            {t("allQuotations")}
          </Link>
          <span className="mx-2 text-zinc-300">|</span>
          <span>{title}</span>
        </p>
      </div>
      <section className="rounded-md border border-[#e6e8ef] bg-white p-4 sm:p-5">
        <div className="grid gap-4 lg:grid-cols-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-zinc-700">{t("validUntil")}</span>
            <input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} className="h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm outline-none focus:border-[var(--theme)]" />
          </label>
          <div>
            <div className="flex items-end gap-2">
              <label className="block min-w-0 flex-1">
                <span className="mb-1.5 block text-sm font-medium text-zinc-700">{t("customer")} <span className="text-rose-500">*</span></span>
                <select value={partyId} onChange={(event) => setPartyId(event.target.value)} className="h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm outline-none focus:border-[var(--theme)]">
                  <option value="">{t("chooseCustomer")}</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                aria-label={t("addCustomer")}
                onClick={() => setCustomerOpen((open) => !open)}
                className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--theme)] text-lg leading-none text-white"
              >
                +
              </button>
            </div>
            {customerOpen ? (
              <div className="mt-2 flex items-end gap-2">
                <label className="block min-w-0 flex-1 text-sm">
                  {t("name")}
                  <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder={t("customerName")} className={fieldClass} />
                </label>
                <ToolbarButton tone="blue" onClick={addCustomer}>
                  {t("save")}
                </ToolbarButton>
              </div>
            ) : null}
          </div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-zinc-700">{t("warehouse")} <span className="text-rose-500">*</span></span>
            <select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} className="h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm outline-none focus:border-[var(--theme)]">
              <option value="">{t("chooseWarehouse")}</option>
              {warehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id)).map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="relative mt-5">
          <span className="mb-1.5 block text-sm font-medium text-zinc-700">{t("product")}</span>
          <div className="flex h-11 items-center gap-2 rounded-md bg-[#f3f4f7] px-3">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="11" cy="11" r="6" />
              <path d="M16 16l4 4" />
            </svg>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("scanSearchProduct")} className="h-full w-full bg-transparent text-sm outline-none placeholder:text-zinc-400" />
          </div>
          {matches.length ? (
            <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-zinc-200 bg-white shadow-lg">
              {matches.map((product) => {
                const onHand = product.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
                return (
                  <li key={product.id}>
                    <button type="button" onClick={() => addProduct(product)} className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-[color-mix(in_srgb,var(--theme)_8%,white)]">
                      <span>
                        {product.name} <span className="ml-2 text-zinc-400">{product.code}</span>
                      </span>
                      <span>
                        {money(product.price)} · {onHand.toFixed(2)} {t("onHand")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
        <div className="mt-4">
          <span className="mb-1.5 block text-sm font-medium text-zinc-700">{t("orderItems")} <span className="text-rose-500">*</span></span>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="bg-[#d5d8e0] text-zinc-700">
                  <th className="px-3 py-2.5 font-medium">#</th>
                  <th className="px-3 py-2.5 font-medium">{t("product")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("netUnitPrice")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("stockColumn")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("qty")}</th>
                  {charges ? <th className="px-3 py-2.5 font-medium">{t("discount")}</th> : null}
                  <th className="px-3 py-2.5 font-medium">{t("subtotal")}</th>
                  <th className="w-10 px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={charges ? 8 : 7} className="px-3 py-3 text-zinc-500">
                      {t("noDataAvailable")}
                    </td>
                  </tr>
                ) : (
                  lines.map((line, index) => {
                    const stock = products.find((item) => item.id === line.productId)?.stocks.find((item) => item.warehouseId === warehouseId)?.qty ?? 0;
                    return (
                      <tr key={line.productId} className="border-b border-[#f0f1f5]">
                        <td className="px-3 py-2">{index + 1}</td>
                        <td className="px-3 py-2">
                          {line.name} <span className="ml-2 text-xs text-zinc-400">{line.code}</span>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(event) => updateLine(setLines, line.productId, { unitPrice: Number(event.target.value) })}
                            className="h-9 w-28 rounded-md border border-[#e4e6ee] px-2"
                          />
                        </td>
                        <td className="px-3 py-2">{stock.toFixed(2)}</td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={line.qty}
                            onChange={(event) => updateLine(setLines, line.productId, { qty: Number(event.target.value) })}
                            className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                          />
                        </td>
                        {charges ? (
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={line.discount}
                              onChange={(event) => updateLine(setLines, line.productId, { discount: Number(event.target.value) })}
                              className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                            />
                          </td>
                        ) : null}
                        <td className="px-3 py-2">{money(lineNet(line).net)}</td>
                        <td className="px-3 py-2 text-right">
                          <button type="button" aria-label={t("remove")} onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))} className="text-zinc-400 hover:text-rose-500">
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
        </div>
        <div className="mt-4 flex justify-end">
          <table className="w-full max-w-xs border border-[#eceff3] text-sm">
            <tbody>
              <tr className="border-b border-[#eceff3]">
                <td className="bg-[#f7f8fb] px-3 py-2">{t("subtotal")}</td>
                <td className="px-3 py-2 text-right">{money(subtotal)}</td>
              </tr>
              {charges ? (
                <tr className="border-b border-[#eceff3]">
                  <td className="bg-[#f7f8fb] px-3 py-2">{t("discount")}</td>
                  <td className="px-3 py-2 text-right">{money(safeDiscount)}</td>
                </tr>
              ) : null}
              <tr>
                <td className="bg-[#f7f8fb] px-3 py-2 font-semibold">{t("grandTotal")}</td>
                <td className="px-3 py-2 text-right font-semibold">{money(grandTotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {charges ? <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-zinc-700">{t("discount")}</span>
            <span className="flex h-10 overflow-hidden rounded-md border border-[#e4e6ee]">
              <input type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(Number(event.target.value))} className="min-w-0 flex-1 px-3 text-sm outline-none" />
              <span className="flex w-10 items-center justify-center border-l border-[#e4e6ee] bg-[#f7f8fb] text-sm text-zinc-500">$</span>
            </span>
          </label>
        </div> : null}
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-medium text-zinc-700">{t("note")}</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} placeholder={t("aFewWords")} className="w-full rounded-md border border-[#e4e6ee] bg-[#f7f8fb] px-3 py-2 text-sm outline-none focus:border-[var(--theme)]" />
        </label>
        {message ? <p className="mt-3 text-sm text-rose-500">{message}</p> : null}
        <button type="button" disabled={pending} onClick={save} className="mt-4 rounded-md bg-[var(--theme)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? t("saving") : t("submit")}
        </button>
      </section>
    </div>
  );
}

export function QuotationDetail({ id }: { id: string }) {
  const access = useAccess();
  const { t } = useAppearance();
  const [row, setRow] = useState<Quotation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getQuotation(id)
      .then(setRow)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : t("couldNotLoadDocument")));
  }, [id, t]);

  async function setStatus(status: QuotationStatus) {
    try {
      setRow(await updateQuotationStatus(id, status));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("couldNotUpdateStatus"));
    }
  }

  if (error && !row) return <p className="text-sm text-rose-500">{error}</p>;
  if (!row || !access.ready) return <p>{t("loading")}</p>;
  if (!access.canSeeRecord({ module: "quotations", warehouseId: row.warehouseId, createdById: row.createdById })) return <NotAuthorized />;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 sm:p-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm text-zinc-400">{t("quotations")}</p>
            <h1 className="text-xl font-semibold text-zinc-800">{row.reference}</h1>
          </div>
          <ToolbarLink tone="green" href="/quotations">
            {t("back")}
          </ToolbarLink>
        </div>
        {error ? <p className="mb-3 text-sm text-rose-500">{error}</p> : null}
        <dl className="grid gap-4 sm:grid-cols-2">
          <Field label={t("customer")} value={row.partyName} />
          <Field label={t("warehouse")} value={row.warehouseName} />
          <Field label={t("status")} value={quotationStatusLabel(t, row.status)} />
          <Field label={t("validUntil")} value={row.validUntil ?? "—"} />
          <Field label={t("subtotal")} value={money(row.subtotal)} />
          <Field label={t("totalDiscount")} value={money(row.discount)} />
          <Field label={t("total")} value={money(row.grandTotal)} />
          <Field label={t("description")} value={row.notes || "—"} />
        </dl>
        <div className="mt-5 flex flex-wrap gap-2">
          {(["draft", "sent", "accepted", "cancelled"] as const).map((status) => (
            <ToolbarButton key={status} tone={row.status === status ? "purpleSolid" : "blue"} onClick={() => setStatus(status)}>
              {quotationStatusLabel(t, status)}
            </ToolbarButton>
          ))}
        </div>
      </section>
      <DataTable
        title={t("products")}
        rows={row.lines}
        getRowId={(line) => line.key}
        searchText={(line) => `${line.productName} ${line.productCode}`}
        columns={[
          { id: "code", header: t("code"), cell: (line) => line.productCode },
          { id: "name", header: t("product"), cell: (line) => line.productName },
          { id: "qty", header: t("quantity"), cell: (line) => line.qty.toFixed(2) },
          { id: "price", header: t("price"), cell: (line) => money(line.unitPrice) },
          { id: "discount", header: t("discount"), cell: (line) => money(line.discount ?? 0) },
          { id: "total", header: t("total"), cell: (line) => money(line.lineTotal) },
        ]}
      />
    </div>
  );
}

function updateLine(
  setLines: Dispatch<SetStateAction<DraftLine[]>>,
  productId: string,
  patch: Partial<DraftLine>,
) {
  setLines((current) => current.map((line) => (line.productId === productId ? { ...line, ...patch } : line)));
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function lineNet(line: { qty: number; unitPrice: number; discount: number }) {
  const gross = round2(Math.max(line.qty, 0) * Math.max(line.unitPrice, 0));
  const cut = Math.min(Math.max(line.discount || 0, 0), gross);
  return { cut, net: round2(gross - cut) };
}

function StatusText({ status, label }: { status: QuotationStatus; label: string }) {
  const color = status === "accepted" ? "text-[#1f9d55]" : status === "cancelled" ? "text-[#ef5350]" : status === "sent" ? "text-[#e39b2b]" : "text-zinc-500";
  return <span className={`font-medium ${color}`}>{label}</span>;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-zinc-700">{value}</dd>
    </div>
  );
}
