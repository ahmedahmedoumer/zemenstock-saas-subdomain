"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, type ReactNode } from "react";
import { CloseIcon, DataTable, ToolbarButton } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import {
  Person,
  Product,
  StockTransfer,
  Warehouse,
  createTransfer,
  decideTransfer,
    getProducts,
  downloadExport,
    money,
  nextTransferReference,
} from "@/lib/api";

import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { cachedWarehouses, cachedCompanySettings, errorText, queryKeys, useInvalidate, usePeople, useTransfers, useWarehouses } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

type DraftLine = { productId: string; name: string; code: string; unitCost: number; qty: number; discount: number; tax: number };

const emptyTransferFilter = { warehouseId: "", status: "" as "" | StockTransfer["status"], from: "", to: "" };

export function TransferView() {
  const access = useAccess();
  const { t } = useAppearance();
  const router = useRouter();
  const [{ filterOpen, draft, applied, actionError }, set] = usePageStore(() => ({
    filterOpen: false,
    draft: emptyTransferFilter,
    applied: emptyTransferFilter,
    actionError: null as string | null,
  }));
  const transfersQuery = useTransfers(true, {
    warehouseId: applied.warehouseId || undefined,
    status: applied.status || undefined,
    from: applied.from || undefined,
    to: applied.to || undefined,
  });
  const warehousesQuery = useWarehouses();
  const usersQuery = usePeople("user");
  const refresh = useInvalidate(queryKeys.transfers, queryKeys.products);
  const rows = (transfersQuery.data ?? []).filter((transfer) =>
    access.canSeeRecord({
      module: "transfer",
      warehouseIds: [transfer.fromWarehouseId, transfer.toWarehouseId],
      createdById: transfer.createdById,
    }),
  );
  const users = usersQuery.data ?? [];
  const error =
    actionError ??
    errorText(transfersQuery.error, t("couldNotLoadRecords")) ??
    errorText(usersQuery.error, t("couldNotLoadRecords"));
  const warehouses = (warehousesQuery.data ?? []).filter((warehouse) => access.allowsWarehouse(warehouse.id));

  return (
    <div className="space-y-3">
      {error ? <p className="text-rose-500">{error}</p> : null}
      <FilterDrawer
        open={filterOpen}
        title={t("filterTransfers")}
        onClose={() => set({ filterOpen: false })}
        onFilter={() => {
          set({ applied: draft, filterOpen: false });
        }}
        onReset={() => {
          set({ draft: emptyTransferFilter, applied: emptyTransferFilter });
        }}
      >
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
          {t("status")}
          <select
            value={draft.status}
            onChange={(event) => set({ draft: { ...draft, status: event.target.value as "" | StockTransfer["status"] } })}
            className={drawerFieldClass}
          >
            <option value="">{t("all")}</option>
            <option value="pending">{t("pending")}</option>
            <option value="approved">{t("approved")}</option>
            <option value="rejected">{t("rejected")}</option>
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
      </FilterDrawer>
      <DataTable
        rows={rows}
        getRowId={(transfer) => transfer.id}
        searchText={(transfer) =>
          `${transfer.reference} ${transfer.fromWarehouseName} ${transfer.toWarehouseName} ${transfer.receiverName ?? ""} ${transfer.status}`
        }
        empty={t("noTransfersYet")}
        columns={[
          {
            id: "date",
            header: t("date"),
            sortable: true,
            sortValue: (transfer) => transfer.createdAt,
            cell: (transfer) => transfer.createdAt.slice(0, 10),
          },
          {
            id: "reference",
            header: t("reference"),
            sortable: true,
            sortValue: (transfer) => transfer.reference,
            cell: (transfer) => <span className="font-medium text-[var(--theme)]">{transfer.reference}</span>,
          },
          {
            id: "from",
            header: t("from"),
            sortable: true,
            sortValue: (transfer) => transfer.fromWarehouseName,
            cell: (transfer) => transfer.fromWarehouseName,
          },
          {
            id: "to",
            header: t("to"),
            sortable: true,
            sortValue: (transfer) => transfer.toWarehouseName,
            cell: (transfer) => transfer.toWarehouseName,
          },
          {
            id: "receiver",
            header: t("receiver"),
            sortable: true,
            sortValue: (transfer) => transfer.receiverName ?? "",
            cell: (transfer) => transfer.receiverName ?? "—",
          },
          {
            id: "status",
            header: t("status"),
            sortable: true,
            sortValue: (transfer) => transfer.status,
            cell: (transfer) => <TransferStatus status={transfer.status} />,
          },
          {
            id: "approver",
            header: t("decidedBy"),
            sortable: true,
            sortValue: (transfer) => transfer.approverName ?? "",
            cell: (transfer) => transfer.approverName ?? "—",
          },
          {
            id: "action",
            header: t("action"),
            cell: (transfer) =>
              transfer.status === "pending" && access.can("transfer", "edit") ? (
                <Decision
                  transfer={transfer}
                  users={users.filter(
                    // Only the owner can record a decision for somebody else.
                    (user) => (access.owner || user.id === access.actorId) &&
                      (user.allWarehouses || user.warehouseIds?.includes(transfer.toWarehouseId) || user.warehouseId === transfer.toWarehouseId),
                  )}
                  onDone={() => void refresh()}
                  onError={(actionError) => set({ actionError })}
                />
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
            <ToolbarButton tone="green" onClick={() => downloadTransferPdf(filtered, t)}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadTransferExcel(filtered, t)}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
            {access.can("transfer", "create") ? (
              <ToolbarButton tone="purpleSolid" onClick={() => router.push(`/transfer/new?draft=${Date.now()}`)}>
                <PlusIcon /> {t("create")}
              </ToolbarButton>
            ) : null}
          </>
        )}
      />
    </div>
  );
}

function Decision({
  transfer,
  users,
  onDone,
  onError,
}: {
  transfer: StockTransfer;
  users: Person[];
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useAppearance();
  const [{ userId }, set] = usePageStore(() => ({
    userId: transfer.receiverId && users.some((user) => user.id === transfer.receiverId) ? transfer.receiverId : users[0]?.id ?? "",
  }));

  async function decide(status: "approved" | "rejected") {
    if (!userId) {
      onError(t("assignUserBeforeDecide").replace("{warehouse}", transfer.toWarehouseName));
      return;
    }
    try {
      await decideTransfer(transfer.id, status, userId);
      onDone();
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : t("couldNotUpdateTransfer"));
    }
  }

  if (!users.length) {
    return <span className="text-rose-500">{t("noUserOnWarehouse").replace("{warehouse}", transfer.toWarehouseName)}</span>;
  }

  return (
    <span className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
      <select value={userId} onChange={(event) => set({ userId: event.target.value })} className="h-9 w-full min-w-0 rounded-md border border-[#e6e6e6] bg-white px-2 sm:w-auto">
        {users.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name}
          </option>
        ))}
      </select>
      <ToolbarButton tone="green" onClick={() => decide("approved")}>
        {t("approve")}
      </ToolbarButton>
      <ToolbarButton tone="red" onClick={() => decide("rejected")}>
        {t("reject")}
      </ToolbarButton>
    </span>
  );
}

export function TransferForm() {
  const access = useAccess();
  const { t } = useAppearance();
  const router = useRouter();
  const usersQuery = usePeople("user");
  const users = usersQuery.data ?? [];
  const draft = useSearchParams().get("draft") ?? "new";
  const [
    { warehouses, products, reference, fromId, toId, receiverId, notes, date, orderTax, discount, shipping, charges, query, lines, message, pending, ready },
    set,
  ] = usePageStore(() => ({
    warehouses: [] as Warehouse[],
    products: [] as Product[],
    reference: "",
    fromId: "",
    toId: "",
    receiverId: "",
    notes: "",
    date: todayInput(),
    orderTax: 0,
    discount: 0,
    shipping: 0,
    charges: true,
    query: "",
    lines: [] as DraftLine[],
    message: null as string | null,
    pending: false,
    ready: false,
  }));

  useEffect(() => {
    let active = true;
    set({ query: "", lines: [], message: null, pending: false, ready: false });
    Promise.all([cachedWarehouses(), getProducts(), nextTransferReference(), cachedCompanySettings().catch(() => null)])
      .then(([warehouseRows, productRows, next, company]) => {
        if (!active) return;
        set({
          warehouses: warehouseRows,
          products: productRows,
          charges: company?.taxDiscountEnabled !== false,
          fromId: warehouseRows.find((warehouse) => warehouse.id === company?.defaultWarehouseId)?.id ?? "",
          toId: "",
          receiverId: "",
          reference: next.reference,
          ready: true,
        });
      })
      .catch((cause: unknown) => {
        if (active) set({ message: cause instanceof Error ? cause.message : t("couldNotLoadTransferForm") });
      });
    return () => {
      active = false;
    };
  }, [draft, set]);

  useEffect(() => {
    set(({ lines: current }) => ({ lines: current.flatMap((line) => {
        const product = products.find((item) => item.id === line.productId);
        const onHand = product?.stocks.find((stock) => stock.warehouseId === fromId)?.qty ?? 0;
        if (!product || onHand <= 0) return [];
        const qty = Math.min(line.qty, onHand);
        const amounts = lineAmounts(product, qty, line.unitCost, charges);
        return [{ ...line, qty, discount: amounts.discount, tax: amounts.tax }];
      }) }));
  }, [charges, fromId, products, set]);

  const receivers = useMemo(
    () => users.filter((user) => user.allWarehouses || user.warehouseIds?.includes(toId) || user.warehouseId === toId),
    [toId, users],
  );

  useEffect(() => {
    set(({ receiverId: current }) => ({ receiverId: receivers.some((user) => user.id === current) ? current : "" }));
  }, [receivers, set]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return products
      .filter((product) => [product.name, product.code, product.genericName].filter(Boolean).join(" ").toLowerCase().includes(needle))
      .slice(0, 8);
  }, [products, query]);

  function available(product: Product) {
    return product.stocks.find((stock) => stock.warehouseId === fromId)?.qty ?? 0;
  }

  function addProduct(product: Product) {
    const onHand = available(product);
    if (onHand <= 0) {
      set({ message: t("productNoQtySource").replace("{name}", product.name) });
      return;
    }
    if (lines.some((line) => line.productId === product.id)) {
      set({ message: t("productAlreadyOnTransfer").replace("{name}", product.name) });
      return;
    }
    set({ message: null });
    const amounts = lineAmounts(product, 1, product.cost, charges);
    set(({ lines: current }) => ({ lines: [
      ...current,
      { productId: product.id, name: product.name, code: product.code, unitCost: product.cost, qty: 1, discount: amounts.discount, tax: amounts.tax },
    ] }));
    set({ query: "" });
  }

  async function save() {
    if (!fromId || !toId) {
      set({ message: t("chooseSourceDestWarehouses") });
      return;
    }
    if (fromId === toId) {
      set({ message: t("chooseDifferentWarehouses") });
      return;
    }
    if (!lines.length) {
      set({ message: t("addAtLeastOneProduct") });
      return;
    }
    if (!receivers.some((user) => user.id === receiverId)) {
      set({ message: t("chooseReceiver") });
      return;
    }
    set({ pending: true });
    try {
      await createTransfer({
        fromWarehouseId: fromId,
        toWarehouseId: toId,
        receiverId,
        date,
        notes: notes.trim() || null,
        discount: charges ? discount : 0,
        orderTax: charges ? orderTax : 0,
        shipping,
        lines: lines.map((line) => ({
          productId: line.productId,
          qty: line.qty,
          unitCost: line.unitCost,
          discount: line.discount,
          tax: line.tax,
        })),
      });
      router.push("/transfer");
    } catch (cause) {
      set({ message: cause instanceof Error ? cause.message : t("couldNotCreateTransfer"), pending: false });
    }
  }

  if (!ready && !message) return <p>{t("loadingForm")}</p>;

  const nets = lines.map((line) => {
    const product = products.find((item) => item.id === line.productId);
    const gross = round2(line.unitCost * line.qty);
    const net = round2(gross - line.discount);
    const subtotal = product?.taxType === "inclusive" ? net : round2(net + line.tax);
    return { net, subtotal };
  });
  const netSum = round2(nets.reduce((sum, line) => sum + line.net, 0));
  const subtotalSum = round2(nets.reduce((sum, line) => sum + line.subtotal, 0));
  const orderTaxAmount = charges ? round2(netSum * (orderTax / 100)) : 0;
  const grandTotal = round2(subtotalSum + orderTaxAmount - (charges ? Math.min(discount, subtotalSum) : 0) + shipping);
  const inputClass = "h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm outline-none focus:border-[var(--theme)]";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-xl font-semibold text-[#2c2c2c]">{t("createTransfer")}</h1>
        <p className="text-sm text-zinc-400">
          <Link href="/transfer" className="hover:text-[var(--theme)]">
            {t("allTransfers")}
          </Link>
          <span className="mx-2 text-zinc-300">|</span>
          <span>{t("createTransfer")}</span>
        </p>
      </div>
    <section className="rounded-md border border-[#e6e8ef] bg-white p-4 sm:p-5">
      <div className="grid gap-4 lg:grid-cols-3">
        <label className="block">
          <FormLabel required>{t("date")}</FormLabel>
          <input type="date" value={date} onChange={(event) => set({ date: event.target.value })} required className={inputClass} />
        </label>
        <label className="block">
          <FormLabel required>{t("fromWarehouse")}</FormLabel>
          <select value={fromId} onChange={(event) => set({ fromId: event.target.value })} className={inputClass}>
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
          <FormLabel required>{t("toWarehouse")}</FormLabel>
          <select value={toId} onChange={(event) => set({ toId: event.target.value })} className={inputClass}>
            <option value="" disabled>
              {t("chooseWarehouse")}
            </option>
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="mt-4 block">
        <FormLabel required>{t("receiver")}</FormLabel>
        <UserSearch users={receivers} value={receiverId} onChange={(receiverId) => set({ receiverId })} />
        {toId && !receivers.length ? <p className="mt-1 text-sm text-rose-500">{t("noUserAssignedWarehouseFull")}</p> : null}
      </label>
      <div className="relative mt-5">
        <FormLabel>{t("product")}</FormLabel>
        <div className="flex h-11 items-center gap-2 rounded-md bg-[#f3f4f7] px-3">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="6" />
            <path d="M16 16l4 4" />
          </svg>
          <input
            value={query}
            onChange={(event) => set({ query: event.target.value })}
            placeholder={t("scanSearchProduct")}
            className="h-full w-full bg-transparent text-sm outline-none placeholder:text-zinc-400"
          />
        </div>
        {message ? <p className="mt-2 text-rose-500">{message}</p> : null}
        {matches.length ? (
          <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-zinc-200 bg-white shadow-lg">
            {matches.map((product) => {
              const onHand = available(product);
              return (
                <li key={product.id}>
                  <button type="button" onClick={() => addProduct(product)} className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-[color-mix(in_srgb,var(--theme)_8%,white)]">
                    <span>
                      {product.name} <span className="ml-2 text-[#222]">{product.code}</span>
                    </span>
                    <span className={onHand <= 0 ? "text-rose-500" : "text-[#222]"}>{onHand.toFixed(2)} {t("inSource")}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead>
            <tr className="bg-[#d5d8e0] text-zinc-700">
              <th className="px-3 py-2.5 font-medium">#</th>
              <th className="px-3 py-2.5 font-medium">{t("product")}</th>
              <th className="px-3 py-2.5 font-medium">{t("netUnitCost")}</th>
              <th className="px-3 py-2.5 font-medium">{t("stockColumn")}</th>
              <th className="px-3 py-2.5 font-medium">{t("qty")}</th>
              {charges ? <th className="px-3 py-2.5 font-medium">{t("discount")}</th> : null}
              {charges ? <th className="px-3 py-2.5 font-medium">{t("tax")}</th> : null}
              <th className="px-3 py-2.5 font-medium">{t("subtotal")}</th>
              <th className="w-10 px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={charges ? 9 : 7} className="px-3 py-3 text-zinc-500">
                  {t("noDataAvailable")}
                </td>
              </tr>
            ) : (
              lines.map((line, index) => {
                const product = products.find((item) => item.id === line.productId);
                const cap = product ? available(product) : line.qty;
                const net = round2(line.unitCost * line.qty - line.discount);
                const subtotal = product?.taxType === "inclusive" ? net : round2(net + line.tax);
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
                        value={line.unitCost}
                        onChange={(event) => updateLine(line.productId, { unitCost: Number(event.target.value) }, true)}
                        className="h-9 w-24 rounded-md border border-[#e4e6ee] px-2"
                      />
                    </td>
                    <td className="px-3 py-2">{cap.toFixed(2)}</td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0.01"
                        max={cap}
                        step="0.01"
                        value={line.qty}
                        onChange={(event) => updateLine(line.productId, { qty: Math.min(Number(event.target.value), cap) }, true)}
                        className="h-9 w-20 rounded-md border border-[#e4e6ee] px-2"
                      />
                    </td>
                    {charges ? <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.discount}
                        onChange={(event) => updateLine(line.productId, { discount: Number(event.target.value) })}
                        className="h-9 w-20 rounded-md border border-[#e4e6ee] px-2"
                      />
                    </td> : null}
                    {charges ? <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.tax}
                        onChange={(event) => updateLine(line.productId, { tax: Number(event.target.value) })}
                        className="h-9 w-20 rounded-md border border-[#e4e6ee] px-2"
                      />
                    </td> : null}
                    <td className="px-3 py-2">{money(subtotal)}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        aria-label={t("remove")}
                        onClick={() => set(({ lines: current }) => ({ lines: current.filter((item) => item.productId !== line.productId) }))}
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
      <div className="mt-4 flex justify-end">
        <table className="w-full max-w-xs border border-[#eceff3] text-sm">
          <tbody>
            {charges ? (
              <tr className="border-b border-[#eceff3]">
                <td className="bg-[#f7f8fb] px-3 py-2">{t("orderTax")}</td>
                <td className="px-3 py-2 text-right">{money(orderTaxAmount)} ({orderTax.toFixed(2)} %)</td>
              </tr>
            ) : null}
            {charges ? (
              <tr className="border-b border-[#eceff3]">
                <td className="bg-[#f7f8fb] px-3 py-2">{t("discount")}</td>
                <td className="px-3 py-2 text-right">{money(discount)}</td>
              </tr>
            ) : null}
            <tr className="border-b border-[#eceff3]">
              <td className="bg-[#f7f8fb] px-3 py-2">{t("shipping")}</td>
              <td className="px-3 py-2 text-right">{money(shipping)}</td>
            </tr>
            <tr>
              <td className="bg-[#f7f8fb] px-3 py-2 font-semibold">{t("grandTotal")}</td>
              <td className="px-3 py-2 text-right font-semibold">{money(grandTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {charges ? <SuffixField label={t("orderTax")} value={orderTax} suffix="%" onChange={(orderTax) => set({ orderTax })} /> : null}
        {charges ? <SuffixField label={t("discount")} value={discount} suffix="$" onChange={(discount) => set({ discount })} /> : null}
        <SuffixField label={t("shipping")} value={shipping} suffix="$" onChange={(shipping) => set({ shipping })} />
      </div>
      <label className="mt-4 block max-w-sm">
        <FormLabel required>{t("status")}</FormLabel>
        <select value="pending" className={inputClass} disabled>
          <option value="pending">{t("pending")}</option>
        </select>
        <p className="mt-1 text-xs text-zinc-400">{t("stockStaysUntilApproved")}</p>
      </label>
      <label className="mt-4 block">
        <FormLabel>{t("note")}</FormLabel>
        <textarea
          value={notes}
          onChange={(event) => set({ notes: event.target.value })}
          rows={4}
          placeholder={t("aFewWords")}
          className="w-full rounded-md border border-[#e4e6ee] bg-[#f7f8fb] px-3 py-2 text-sm outline-none focus:border-[var(--theme)]"
        />
      </label>
      {message ? <p className="mt-3 text-sm text-rose-500">{message}</p> : null}
      <button type="button" disabled={pending} onClick={save} className="mt-4 rounded-md bg-[var(--theme)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
        {pending ? t("saving") : t("submit")}
      </button>
    </section>
    </div>
  );

  function updateLine(productId: string, patch: Partial<DraftLine>, reprice = false) {
    set(({ lines: current }) => ({ lines: current.map((item) => {
        if (item.productId !== productId) return item;
        const next = { ...item, ...patch };
        if (!reprice) return next;
        const product = products.find((entry) => entry.id === productId);
        if (!product) return next;
        const amounts = lineAmounts(product, next.qty, next.unitCost, charges);
        return { ...next, discount: amounts.discount, tax: amounts.tax };
      }) }));
  }
}

function FormLabel({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <span className="mb-1.5 block text-sm font-medium text-zinc-700">
      {children}
      {required ? <span className="text-rose-500"> *</span> : null}
    </span>
  );
}

function SuffixField({ label, value, suffix, onChange }: { label: string; value: number; suffix: string; onChange: (value: number) => void }) {
  return (
    <label className="block">
      <FormLabel>{label}</FormLabel>
      <span className="flex h-10 overflow-hidden rounded-md border border-[#e4e6ee]">
        <input
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="min-w-0 flex-1 px-3 text-sm outline-none"
        />
        <span className="flex w-10 items-center justify-center border-l border-[#e4e6ee] bg-[#f7f8fb] text-sm text-zinc-500">{suffix}</span>
      </span>
    </label>
  );
}

function lineAmounts(product: Product, qty: number, unitCost: number, enabled = true) {
  if (!enabled) return { discount: 0, tax: 0 };
  const gross = round2(Math.max(unitCost, 0) * Math.max(qty, 0));
  const discount = round2(gross * (Number(product.discount || 0) / 100));
  const net = round2(gross - discount);
  const rate = Number(product.orderTax || 0) / 100;
  const tax = product.taxType === "inclusive" ? round2(rate === 0 ? 0 : net - net / (1 + rate)) : round2(net * rate);
  return { discount, tax };
}

function todayInput() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function TransferStatus({ status }: { status: StockTransfer["status"] }) {
  const { t } = useAppearance();
  const styles = {
    pending: "text-[#e39b2b]",
    approved: "text-[#1f9d55]",
    rejected: "text-[#ef5350]",
  };
  const label = status === "pending" ? t("pending") : status === "approved" ? t("approved") : t("rejected");
  return <span className={`font-medium ${styles[status]}`}>{label}</span>;
}

const fieldClass = "mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-[#222] outline-none focus:border-[#b9cdfb]";

function UserSearch({ users, value, onChange }: { users: Person[]; value: string; onChange: (id: string) => void }) {
  const { t } = useAppearance();
  const selected = users.find((user) => user.id === value);
  const [{ query, open }, set] = usePageStore(() => ({
    query: "",
    open: false,
  }));
  const needle = query.trim().toLowerCase();
  const matches = users.filter((user) => {
    if (!needle) return true;
    return `${user.name} ${user.email ?? ""} ${user.phone ?? ""}`.toLowerCase().includes(needle);
  });

  return (
    <div className="relative">
      <input
        value={open ? query : selected ? `${selected.name}${selected.email ? ` · ${selected.email}` : ""}` : ""}
        onFocus={() => {
          set({ query: "", open: true });
        }}
        onChange={(event) => {
          set({ query: event.target.value, open: true });
        }}
        onBlur={() => window.setTimeout(() => set({ open: false }), 150)}
        placeholder={users.length ? t("searchDestinationUser") : t("noUserAssignedWarehouse")}
        disabled={!users.length}
        className={fieldClass}
        role="combobox"
        aria-expanded={open}
        aria-label={t("receiver")}
      />
      {open && users.length ? (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-zinc-200 bg-white shadow-lg">
          {matches.length ? (
            matches.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(user.id);
                    set({ query: "", open: false });
                  }}
                  className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-[color-mix(in_srgb,var(--theme)_8%,white)]"
                >
                  <span className="text-[#222]">{user.name}</span>
                  <span className="text-xs text-zinc-400">{user.email || user.phone || t("noContact")}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-sm text-zinc-400">{t("noMatchingUser")}</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}

function downloadTransferPdf(transfers: StockTransfer[], t: (key: string) => string) {
  const headers = [t("date"), t("reference"), t("from"), t("to"), t("receiver"), t("status"), t("decidedBy")];
  const rows = transfers.map((transfer) => [
    transfer.createdAt.slice(0, 10),
    transfer.reference,
    transfer.fromWarehouseName,
    transfer.toWarehouseName,
    transfer.receiverName ?? "",
    transfer.status,
    transfer.approverName ?? "",
  ]);
  void downloadExport({ format: "pdf", title: t("transfer"), filename: "transfers.pdf", headers, rows }).catch((error: unknown) =>
    window.alert(error instanceof Error ? error.message : t("couldNotDownloadPdf")),
  );
}

function downloadTransferExcel(transfers: StockTransfer[], t: (key: string) => string) {
  const headers = [t("date"), t("reference"), t("from"), t("to"), t("receiver"), t("status"), t("decidedBy")];
  const rows = transfers.map((transfer) => [
    transfer.createdAt.slice(0, 10),
    transfer.reference,
    transfer.fromWarehouseName,
    transfer.toWarehouseName,
    transfer.receiverName ?? "",
    transfer.status,
    transfer.approverName ?? "",
  ]);
  void downloadExport({ format: "excel", title: t("transfer"), filename: "transfers.xls", headers, rows }).catch((error: unknown) =>
    window.alert(error instanceof Error ? error.message : t("couldNotDownloadExcel")),
  );
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" />
    </svg>
  );
}

function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M7 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5Z" />
      <path d="M14 3.5V9h5" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
