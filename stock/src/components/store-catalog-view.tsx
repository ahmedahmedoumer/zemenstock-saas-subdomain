"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, type ReactNode } from "react";
import { CloseIcon, DataTable, FileIcon, PencilIcon, RowAction, ToolbarButton, ToolbarLink } from "@/components/data-table";
import { FilterSelect } from "@/components/filter-select";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/confirm-dialog";
import {
  StoreBrand,
  StoreCategory,
  StoreCollection,
  StoreOrderRow,
  createStoreBrand,
  createStoreCategory,
  createStoreDiscount,
  deleteStoreBrand,
  deleteStoreCategory,
  deleteStoreCollection,
  deleteStoreOrder,
  getStoreBrands,
  getStoreCategories,
  getStoreCollections,
  getStoreOrder,
  getStoreOrders,
  createUnit,
  deleteUnit,
  getUnits,
} from "@/lib/api";
import { pushAlert } from "@/lib/alerts";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { useProducts } from "@/lib/queries";
import { CollectionEditor } from "@/components/collection-form";
import { usePageStore } from "@/lib/use-page-store";

const fieldClass = "mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-sm text-[#222] outline-none focus:border-[#b9cdfb]";

const orderStatuses: StoreOrderRow["status"][] = ["placed", "confirmed", "shipped", "delivered", "cancelled"];

function orderStatusLabel(t: (key: string) => string, status: StoreOrderRow["status"]) {
  const keys: Record<StoreOrderRow["status"], string> = {
    placed: "pending",
    confirmed: "orderStatusConfirmed",
    shipped: "orderStatusShipped",
    delivered: "delivered",
    cancelled: "orderStatusCancelled",
  };
  return t(keys[status]);
}

const orderStatusTone: Record<StoreOrderRow["status"], string> = {
  placed: "text-[#e39b2b]",
  confirmed: "text-[var(--theme)]",
  shipped: "text-[#3b82f6]",
  delivered: "text-[#1f9d55]",
  cancelled: "text-[#ef5350]",
};

export function CollectionsView() {
  const { t } = useAppearance();
  const access = useAccess();
  const [{ rows, error }, set] = usePageStore(() => ({
    rows: [] as StoreCollection[],
    error: null as string | null,
  }));

  function load() {
    getStoreCollections()
      .then((collections) => {
        set({ rows: collections, error: null });
      })
      .catch((cause: unknown) => set({ error: cause instanceof Error ? cause.message : t("couldNotLoadCollections") }));
  }

  useEffect(() => {
    load();
  }, []);

  async function onDelete(row: StoreCollection) {
    if (!(await confirmAction(`Delete ${row.name}?`, { title: t("deleteCollection"), confirmLabel: t("delete") }))) return;
    try {
      await deleteStoreCollection(row.id);
      load();
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotDeleteCollection") });
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <DataTable
        title={t("collections")}
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.name} ${row.slug} ${row.description ?? ""}`}
        empty={t("noCollectionsYet")}
        columns={[
          { id: "order", header: t("orderColumn"), sortable: true, sortValue: (row) => row.sortOrder ?? 0, cell: (row) => row.sortOrder ?? 0 },
          {
            id: "name",
            header: t("title"),
            sortable: true,
            sortValue: (row) => row.name,
            cell: (row) =>
              access.can("store", "edit") ? (
                <Link href={`/store/collections/${row.id}`} className="font-medium text-[#222] hover:underline">
                  {row.name}
                </Link>
              ) : (
                <span className="font-medium text-[#222]">{row.name}</span>
              ),
          },
          { id: "slug", header: t("slug"), cell: (row) => row.slug },
          { id: "products", header: t("products"), sortable: true, sortValue: (row) => row.productIds.length, cell: (row) => row.productIds.length },
          { id: "limit", header: t("limit"), sortable: true, sortValue: (row) => row.displayLimit ?? 10, cell: (row) => row.displayLimit ?? 10 },
          {
            id: "action",
            header: t("action"),
            cell: (row) => (
              <span className="inline-flex gap-1.5">
                {access.can("store", "edit") ? (
                  <RowAction tone="green" label={t("edit")} href={`/store/collections/${row.id}`}>
                    <PencilIcon />
                  </RowAction>
                ) : null}
                {access.can("store", "delete") ? (
                  <RowAction tone="red" label={t("delete")} onClick={() => void onDelete(row)}>
                    <CloseIcon />
                  </RowAction>
                ) : null}
              </span>
            ),
          },
        ]}
        toolbar={() =>
          access.can("store", "create") ? (
            <ToolbarLink href="/store/collections/new" tone="purpleSolid">
              {t("create")}
            </ToolbarLink>
          ) : null
        }
      />
    </div>
  );
}

export function CollectionCreateView() {
  return <CollectionEditor />;
}

export function CollectionEditView({ collectionId }: { collectionId: string }) {
  return <CollectionEditor collectionId={collectionId} />;
}

export function OrdersView() {
  const { t } = useAppearance();
  const [{ rows, error, status, from, to, resetKey }, set] = usePageStore(() => ({
    rows: [] as StoreOrderRow[],
    error: null as string | null,
    status: "",
    from: "",
    to: "",
    resetKey: 0,
  }));

  function load() {
    getStoreOrders()
      .then((orders) => {
        set({ rows: orders, error: null });
      })
      .catch((cause: unknown) => set({ error: cause instanceof Error ? cause.message : t("couldNotLoadOrders") }));
  }

  useEffect(() => {
    load();
  }, []);

  function clearFilters() {
    set({ status: "", from: "", to: "" });
    set(({ resetKey: value }) => ({ resetKey: value + 1 }));
  }

  const rangeError = from && to && from > to ? t("dateRangeFromInvalid") : null;
  const filtered = rangeError
    ? []
    : rows.filter((row) => {
        if (status && row.status !== status) return false;
        const date = row.createdAt.slice(0, 10);
        if (from && date < from) return false;
        if (to && date > to) return false;
        return true;
      });

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <DataTable
        key={resetKey}
        title={t("onlineOrders")}
        rows={filtered}
        getRowId={(row) => row.id}
        searchPlaceholder={t("searchOrders")}
        searchText={(row) => `${row.reference} ${row.customer.name} ${row.customer.email} ${orderStatusLabel(t, row.status)} ${paymentText(row, t)}`}
        empty={rangeError ?? t("noOnlineOrdersYet")}
        minWidth={1180}
        columns={[
          { id: "order", header: t("orderColumn"), sortable: true, sortValue: (row) => row.reference, cell: (row) => row.reference },
          { id: "customer", header: t("customer"), sortable: true, sortValue: (row) => row.customer.name, cell: (row) => row.customer.name },
          {
            id: "status",
            header: t("status"),
            sortable: true,
            sortValue: (row) => row.status,
            cell: (row) => <span className={`text-sm font-medium ${orderStatusTone[row.status]}`}>{orderStatusLabel(t, row.status)}</span>,
          },
          {
            id: "payment",
            header: t("paymentLabel"),
            sortable: true,
            sortValue: (row) => paymentText(row, t),
            cell: (row) => <PaymentLabel row={row} />,
          },
          {
            id: "cancellation",
            header: t("cancellation"),
            cell: (row) => (row.status === "cancelled" ? <span className="text-[#ef5350]">{t("orderStatusCancelled")}</span> : "—"),
          },
          {
            id: "total",
            header: t("total"),
            sortable: true,
            sortValue: (row) => Number(row.totals.payable),
            cell: (row) => orderTotal(row),
          },
          { id: "date", header: t("date"), sortable: true, sortValue: (row) => row.createdAt, cell: (row) => orderDate(row.createdAt) },
          {
            id: "actions",
            header: t("actions"),
            cell: (row) => <OrderActions row={row} onDeleted={load} />,
          },
        ]}
        toolbar={() => (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <FilterSelect
              value={status}
              onValueChange={(status) => set({ status })}
              emptyLabel={t("allStatuses")}
              placeholder={t("allStatuses")}
              options={orderStatuses.map((item) => ({ value: item, label: orderStatusLabel(t, item) }))}
              className="sm:w-40"
            />
            <Input
              type="date"
              aria-label={t("fromDate")}
              value={from}
              max={to || undefined}
              onChange={(event) => set({ from: event.target.value })}
              className="h-10 sm:w-40"
            />
            <Input
              type="date"
              aria-label={t("toDate")}
              value={to}
              min={from || undefined}
              onChange={(event) => set({ to: event.target.value })}
              className="h-10 sm:w-40"
            />
            <ToolbarButton tone="blue" onClick={clearFilters}>
              {t("clearFilters")}
            </ToolbarButton>
          </div>
        )}
      />
    </div>
  );
}

function OrderActions({ row, onDeleted, showView = true }: { row: StoreOrderRow; onDeleted: () => void; showView?: boolean }) {
  const { t } = useAppearance();
  const access = useAccess();
  const router = useRouter();
  const [{ busy }, set] = usePageStore(() => ({
    busy: false,
  }));
  const canConfirm = access.can("sales", "create") && row.status !== "cancelled";
  const canCancel = access.can("store", "delete");

  async function onConfirm() {
    const confirmed = await confirmAction(t("createSaleFromOrderConfirm").replace("{reference}", row.reference), {
      title: t("confirmOrder"),
      confirmLabel: t("createSaleFromOrder"),
    });
    if (!confirmed) return;
    router.push(`/sales/new?order=${encodeURIComponent(row.id)}`);
  }

  async function onCancel() {
    const confirmed = await confirmAction(t("deleteOrderConfirm").replace("{reference}", row.reference), {
      title: t("cancelOrder"),
      confirmLabel: t("delete"),
    });
    if (!confirmed) return;
    set({ busy: true });
    try {
      await deleteStoreOrder(row.id);
      pushAlert("success", t("orderWasDeleted").replace("{reference}", row.reference));
      onDeleted();
    } catch {
      set({ busy: false });
    }
  }

  if (!canConfirm && !canCancel && !showView) return <span className="text-zinc-300">—</span>;

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {canConfirm ? (
        <ToolbarButton tone="green" disabled={busy} onClick={() => void onConfirm()}>
          {t("confirm")}
        </ToolbarButton>
      ) : null}
      {canCancel ? (
        <ToolbarButton tone="red" disabled={busy} onClick={() => void onCancel()}>
          {t("cancel")}
        </ToolbarButton>
      ) : null}
      {showView ? (
        <ToolbarLink href={`/store/orders/${row.id}`} tone="blue">
          {t("viewDetail")}
        </ToolbarLink>
      ) : null}
    </span>
  );
}

export function OrderDetailView({ orderId }: { orderId: string }) {
  const { t } = useAppearance();
  const router = useRouter();
  const [{ row, error }, set] = usePageStore(() => ({
    row: null as StoreOrderRow | null,
    error: null as string | null,
  }));

  useEffect(() => {
    let active = true;
    getStoreOrder(orderId)
      .then((order) => {
        if (!active) return;
        set({ row: order, error: null });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        set({ error: cause instanceof Error ? cause.message : t("couldNotLoadOrder") });
      });
    return () => {
      active = false;
    };
  }, [orderId, set]);

  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!row) return <p className="text-sm text-zinc-400">{t("loadingOrder")}</p>;

  const address = [row.shippingAddress.line1, row.shippingAddress.line2, row.shippingAddress.city, row.shippingAddress.region, row.shippingAddress.country, row.shippingAddress.postalCode]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#eef0f6] bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-zinc-400">Online order</p>
            <h1 className="text-xl font-semibold text-zinc-800">{row.reference}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <OrderActions row={row} showView={false} onDeleted={() => router.push("/store/orders")} />
            <ToolbarLink href="/store/orders" tone="blue">
              Back
            </ToolbarLink>
          </div>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          <DetailItem label={t("customer")} value={row.customer.name} />
          <DetailItem label={t("email")} value={row.customer.email} />
          <DetailItem label={t("phone")} value={row.shippingAddress.phone} />
          <DetailItem label={t("status")} value={<span className={`font-medium ${orderStatusTone[row.status]}`}>{orderStatusLabel(t, row.status)}</span>} />
          <DetailItem label={t("paymentLabel")} value={<PaymentLabel row={row} />} />
          <DetailItem label={t("warehouse")} value={row.warehouseName || "—"} />
          <DetailItem label={t("shipTo")} value={address || "—"} />
          <DetailItem label={t("shipping")} value={`${row.shipping.name} · ${moneyAmount(row.shipping.amount, row)}`} />
          <DetailItem label={t("date")} value={orderDate(row.createdAt)} />
          <DetailItem label={t("notes")} value={row.notes || "—"} />
          <DetailItem label={t("subtotal")} value={moneyAmount(row.totals.subtotal, row)} />
          <DetailItem label={t("discount")} value={row.discountCode ? `${row.discountCode} · ${moneyAmount(row.totals.discount, row)}` : moneyAmount(row.totals.discount, row)} />
          <DetailItem label={t("tax")} value={moneyAmount(row.totals.tax, row)} />
          <DetailItem label={t("total")} value={orderTotal(row)} />
        </dl>
      </section>
      <DataTable
        title={t("products")}
        rows={row.lines}
        getRowId={(line) => line.productId}
        searchText={(line) => `${line.name} ${line.code}`}
        columns={[
          { id: "code", header: t("code"), sortable: true, sortValue: (line) => line.code, cell: (line) => line.code },
          { id: "name", header: t("product"), sortable: true, sortValue: (line) => line.name, cell: (line) => line.name },
          { id: "qty", header: t("quantity"), sortable: true, sortValue: (line) => Number(line.qty), cell: (line) => Number(line.qty).toFixed(2) },
          { id: "price", header: t("price"), sortable: true, sortValue: (line) => Number(line.unitPrice), cell: (line) => moneyAmount(line.unitPrice, row) },
          { id: "total", header: t("total"), sortable: true, sortValue: (line) => Number(line.lineTotal), cell: (line) => moneyAmount(line.lineTotal, row) },
        ]}
      />
    </div>
  );
}

function DetailItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-zinc-400">{label}</dt>
      <dd className="mt-1 text-sm text-zinc-800">{value}</dd>
    </div>
  );
}

function PaymentLabel({ row }: { row: StoreOrderRow }) {
  const { t } = useAppearance();
  if (row.paymentStatus === "paid") return <span className="text-sm font-medium text-[#1f9d55]">{t("paid")}</span>;
  if (row.paymentMethod === "bank") {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-[var(--theme)]">
        {t("pendingReview")} <FileIcon />
      </span>
    );
  }
  return <span className="text-sm font-medium text-[#e39b2b]">{t("unpaid")}</span>;
}

function paymentText(row: StoreOrderRow, t: (key: string) => string) {
  if (row.paymentStatus === "paid") return t("paid");
  if (row.paymentMethod === "bank") return t("pendingReview");
  return t("unpaid");
}

function orderTotal(row: StoreOrderRow) {
  return moneyAmount(row.totals.payable, row);
}

function moneyAmount(value: number, row: StoreOrderRow) {
  const amount = Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const symbol = row.totals.currencySymbol || row.totals.currency || "";
  return symbol ? `${symbol} ${amount}` : amount;
}

function orderDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 19).replace("T", " ");
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

const optionTabs = [
  { id: "categories", labelKey: "categories" },
  { id: "brands", labelKey: "storeBrands" },
  { id: "units", labelKey: "storeUnits" },
] as const;

export function OptionsView() {
  const { t } = useAppearance();
  const requested = useSearchParams().get("tab");
  const tab = optionTabs.some((item) => item.id === requested) ? requested : "categories";
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {optionTabs.map((item) => (
          <Link
            key={item.id}
            href={`/products/options?tab=${item.id}`}
            className={`rounded-md px-3 py-1.5 text-sm ${tab === item.id ? "bg-[color-mix(in_srgb,var(--theme)_12%,white)] font-medium text-[var(--theme)]" : "bg-white text-[#4a4a4a]"}`}
          >
            {t(item.labelKey)}
          </Link>
        ))}
      </div>
      {tab === "categories" ? <CategoriesTable /> : null}
      {tab === "brands" ? <BrandsTable /> : null}
      {tab === "units" ? <UnitsTable /> : null}
    </div>
  );
}

export function OptionCreateView({ kind }: { kind: "categories" | "brands" | "units" | "discounts" }) {
  const { t } = useAppearance();
  if (kind === "discounts") return <DiscountForm />;
  if (kind === "units") return <UnitForm />;
  return (
    <NameForm
      title={kind === "categories" ? t("createCategory") : t("createBrand")}
      back={`/products/options?tab=${kind}`}
      onSubmit={(body) => (kind === "categories" ? createStoreCategory(body) : createStoreBrand(body))}
    />
  );
}

function CategoriesTable() {
  const { t } = useAppearance();
  const access = useAccess();
  const [{ rows, virtual, error }, set] = usePageStore(() => ({
    rows: [] as StoreCategory[],
    virtual: [] as string[],
    error: null as string | null,
  }));

  function load() {
    getStoreCategories()
      .then((result) => {
        set({ rows: result.categories, virtual: result.virtual, error: null });
      })
      .catch((cause: unknown) => set({ error: cause instanceof Error ? cause.message : t("couldNotLoadStoreCategories") }));
  }

  useEffect(() => {
    load();
  }, []);

  async function onDelete(row: StoreCategory) {
    if (!(await confirmAction(`Delete ${row.name}?`, { title: t("deleteCategoryTitleStore"), confirmLabel: t("delete") }))) return;
    try {
      await deleteStoreCategory(row.id);
      load();
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotDeleteCategory") });
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {virtual.length ? <p className="text-sm text-zinc-500">Used on products and not saved yet: {virtual.join(", ")}</p> : null}
      <DataTable
        title={t("categories")}
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.name} ${row.slug}`}
        empty={t("noStoreCategoriesYet")}
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
          { id: "slug", header: t("slug"), cell: (row) => row.slug },
          { id: "published", header: t("published"), cell: (row) => (row.published ? t("yes") : t("no")) },
          {
            id: "action",
            header: t("action"),
            cell: (row) =>
              access.can("products", "delete") ? (
                <RowAction tone="red" label={t("delete")} onClick={() => void onDelete(row)}>
                  <CloseIcon />
                </RowAction>
              ) : null,
          },
        ]}
        toolbar={() =>
          access.can("products", "create") ? (
            <ToolbarLink href="/products/options/categories/new" tone="purpleSolid">
              {t("create")}
            </ToolbarLink>
          ) : null
        }
      />
    </div>
  );
}

function BrandsTable() {
  const { t } = useAppearance();
  const access = useAccess();
  const [{ rows, virtual, error }, set] = usePageStore(() => ({
    rows: [] as StoreBrand[],
    virtual: [] as string[],
    error: null as string | null,
  }));

  function load() {
    getStoreBrands()
      .then((result) => {
        set({ rows: result.brands, virtual: result.virtual, error: null });
      })
      .catch((cause: unknown) => set({ error: cause instanceof Error ? cause.message : t("couldNotLoadBrands") }));
  }

  useEffect(() => {
    load();
  }, []);

  async function onDelete(row: StoreBrand) {
    if (!(await confirmAction(`Delete ${row.name}?`, { title: t("deleteBrandTitle"), confirmLabel: t("delete") }))) return;
    try {
      await deleteStoreBrand(row.id);
      load();
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotDeleteBrand") });
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {virtual.length ? <p className="text-sm text-zinc-500">Used on products and not saved yet: {virtual.join(", ")}</p> : null}
      <DataTable
        title={t("storeBrands")}
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.name} ${row.slug}`}
        empty={t("noBrandsYet")}
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
          { id: "slug", header: t("slug"), cell: (row) => row.slug },
          { id: "published", header: t("published"), cell: (row) => (row.published ? t("yes") : t("no")) },
          {
            id: "action",
            header: t("action"),
            cell: (row) =>
              access.can("products", "delete") ? (
                <RowAction tone="red" label={t("delete")} onClick={() => void onDelete(row)}>
                  <CloseIcon />
                </RowAction>
              ) : null,
          },
        ]}
        toolbar={() =>
          access.can("products", "create") ? (
            <ToolbarLink href="/products/options/brands/new" tone="purpleSolid">
              {t("create")}
            </ToolbarLink>
          ) : null
        }
      />
    </div>
  );
}

function UnitsTable() {
  const { t } = useAppearance();
  const access = useAccess();
  const products = useProducts();
  const [{ rows, error }, set] = usePageStore(() => ({
    rows: [] as Array<{ id: string; name: string; shortName: string }>,
    error: null as string | null,
  }));

  useEffect(() => {
    getUnits()
      .then((rows) => set({ rows }))
      .catch((cause: unknown) => set({ error: cause instanceof Error ? cause.message : t("couldNotLoadUnits") }));
  }, [set]);

  const virtual = [...new Set((products.data ?? []).map((product) => product.unit.trim()).filter((name) => name && !rows.some((row) => row.shortName === name || row.name.toLowerCase() === name.toLowerCase())))];

  async function onDelete(unit: { id: string; name: string; shortName: string }) {
    if (rows.length <= 1) {
      set({ error: t("keepOneUnit") });
      return;
    }
    if (!(await confirmAction(`Delete ${unit.name}?`, { title: t("deleteUnitTitle"), confirmLabel: t("delete") }))) return;
    try {
      await deleteUnit(unit.id);
      set(({ rows: current }) => ({ rows: current.filter((item) => item.id !== unit.id) }));
      set({ error: null });
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotDeleteUnit") });
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {virtual.length ? <p className="text-sm text-zinc-500">Used on products and not saved yet: {virtual.join(", ")}</p> : null}
      <DataTable
        title={t("storeUnits")}
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.name} ${row.shortName}`}
        empty={t("noUnitsYet")}
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
          { id: "shortName", header: t("shortName"), sortable: true, sortValue: (row) => row.shortName, cell: (row) => row.shortName },
          {
            id: "action",
            header: t("action"),
            cell: (row) =>
              access.can("products", "delete") ? (
                <RowAction tone="red" label={t("delete")} onClick={() => void onDelete(row)}>
                  <CloseIcon />
                </RowAction>
              ) : null,
          },
        ]}
        toolbar={() =>
          access.can("products", "create") ? (
            <ToolbarLink href="/products/options/units/new" tone="purpleSolid">
              {t("create")}
            </ToolbarLink>
          ) : null
        }
      />
    </div>
  );
}

function UnitForm() {
  const { t } = useAppearance();
  const router = useRouter();
  const [{ error }, set] = usePageStore(() => ({
    error: null as string | null,
  }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const shortName = String(form.get("shortName") ?? "").trim();
    try {
      await createUnit({ name, shortName });
      router.push("/products/options?tab=units");
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotSaveUnit") });
    }
  }

  return (
    <form onSubmit={submit} className="max-w-lg space-y-3 rounded-lg border border-[#ececec] bg-white p-5">
      <h1 className="text-lg font-semibold text-zinc-800">{t("createUnit")}</h1>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <label className="block text-sm text-zinc-500">
        {t("name")}
        <input name="name" required placeholder={t("piecePlaceholder")} className={fieldClass} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("shortName")}
        <input name="shortName" required placeholder={t("pcPlaceholder")} className={fieldClass} />
      </label>
      <div className="flex gap-2">
        <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
          {t("save")}
        </button>
        <Link href="/products/options?tab=units" className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm text-zinc-600">
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}

function NameForm({
  title,
  back,
  onSubmit,
}: {
  title: string;
  back: string;
  onSubmit: (body: { name: string; description: string | null; published: boolean }) => Promise<unknown>;
}) {
  const { t } = useAppearance();
  const router = useRouter();
  const [{ error }, set] = usePageStore(() => ({
    error: null as string | null,
  }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await onSubmit({
        name: String(form.get("name") ?? ""),
        description: String(form.get("description") ?? "") || null,
        published: form.get("published") === "on",
      });
      router.push(back);
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotSave") });
    }
  }

  return (
    <form onSubmit={submit} className="max-w-lg space-y-3 rounded-lg border border-[#ececec] bg-white p-5">
      <h1 className="text-lg font-semibold text-zinc-800">{title}</h1>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <label className="block text-sm text-zinc-500">
        {t("name")}
        <input name="name" required className={fieldClass} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("description")}
        <textarea name="description" className={`${fieldClass} h-24 py-2`} />
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-600">
        <input name="published" type="checkbox" defaultChecked />
        {t("published")}
      </label>
      <div className="flex gap-2">
        <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
          {t("save")}
        </button>
        <Link href={back} className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm text-zinc-600">
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}

function DiscountForm() {
  const { t } = useAppearance();
  const router = useRouter();
  const [{ error }, set] = usePageStore(() => ({
    error: null as string | null,
  }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await createStoreDiscount({
        code: String(form.get("code") ?? ""),
        name: String(form.get("name") ?? ""),
        type: String(form.get("type") ?? "percent") === "fixed" ? "fixed" : "percent",
        value: Number(form.get("value") ?? 0),
        active: form.get("active") === "on",
      });
      router.push("/products/options?tab=discounts");
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotSaveDiscount") });
    }
  }

  return (
    <form onSubmit={submit} className="max-w-lg space-y-3 rounded-lg border border-[#ececec] bg-white p-5">
      <h1 className="text-lg font-semibold text-zinc-800">{t("createDiscount")}</h1>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <label className="block text-sm text-zinc-500">
        {t("code")}
        <input name="code" required className={fieldClass} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("name")}
        <input name="name" required className={fieldClass} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("type")}
        <select name="type" className={fieldClass}>
          <option value="percent">{t("percent")}</option>
          <option value="fixed">{t("fixedAmount")}</option>
        </select>
      </label>
      <label className="block text-sm text-zinc-500">
        {t("value")}
        <input name="value" type="number" min="0.01" step="0.01" required className={fieldClass} />
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-600">
        <input name="active" type="checkbox" defaultChecked />
        {t("active")}
      </label>
      <div className="flex gap-2">
        <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
          {t("save")}
        </button>
        <Link href="/products/options?tab=discounts" className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm text-zinc-600">
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}
