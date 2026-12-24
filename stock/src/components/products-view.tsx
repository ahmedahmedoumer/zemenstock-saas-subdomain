"use client";

import { useState } from "react";
import {
  CloseIcon,
  DataTable,
  EyeIcon,
  PencilIcon,
  RowAction,
  ToolbarButton,
  ToolbarLink,
} from "@/components/data-table";
import { confirmAction } from "@/components/confirm-dialog";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import { ImportModal } from "@/components/import-modal";
import { SearchSelect } from "@/components/search-select";
import {
  DEFAULT_PAGE_SIZE,
  ImportResult,
  Product,
  deleteProduct,
  downloadExport,
  imageSrc,
  importProducts,
  productImages,
} from "@/lib/api";
import { pushAlert } from "@/lib/alerts";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { errorText, queryKeys, useInvalidate, useProducts, useProductsPage } from "@/lib/queries";

const emptyProductFilter = { code: "", productId: "", category: "", brand: "" };

function uniqueNames(values: Array<string | null | undefined>) {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))].sort((a, b) =>
    a.localeCompare(b),
  );
}

export function ProductsView() {
  const access = useAccess();
  const { t } = useAppearance();
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(emptyProductFilter);
  const [applied, setApplied] = useState(emptyProductFilter);
  const productsQuery = useProductsPage({
    page: page + 1,
    limit: pageSize,
    code: applied.code || undefined,
    productId: applied.productId || undefined,
    category: applied.category || undefined,
    brand: applied.brand || undefined,
  });
  const catalogQuery = useProducts();
  const catalog = catalogQuery.data ?? [];
  const productOptions = catalog.map((product) => ({ value: product.id, label: `${product.name} · ${product.code}` }));
  const categoryOptions = uniqueNames(catalog.map((product) => product.category)).map((name) => ({ value: name, label: name }));
  const brandOptions = uniqueNames(catalog.map((product) => product.brand)).map((name) => ({ value: name, label: name }));
  const refresh = useInvalidate(queryKeys.products);
  const rows = (productsQuery.data?.items ?? []).filter((product) =>
    access.canSeeRecord({
      module: "products",
      warehouseId: product.warehouseId,
      warehouseIds: product.stocks.map((stock) => stock.warehouseId),
      shared: true,
    }),
  );
  const total = productsQuery.data?.total ?? 0;
  const loading = productsQuery.isPending;
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? errorText(productsQuery.error, t("couldNotLoadProducts"));

  async function onDelete(product: Product) {
    if (!(await confirmAction(`${t("delete")} ${product.name}?`, { title: t("delete"), confirmLabel: t("delete") }))) return;
    try {
      await deleteProduct(product.id);
      await refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("somethingWrong"));
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <FilterDrawer
        open={filterOpen}
        title={t("filterProducts")}
        onClose={() => setFilterOpen(false)}
        onFilter={() => {
          setApplied(draft);
          setPage(0);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraft(emptyProductFilter);
          setApplied(emptyProductFilter);
          setPage(0);
        }}
      >
        <label className="block text-sm text-zinc-500">
          {t("code")}
          <input value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} className={drawerFieldClass} />
        </label>
        <SearchSelect
          label={t("product")}
          value={draft.productId}
          onChange={(productId) => setDraft({ ...draft, productId })}
          options={productOptions}
          placeholder={t("chooseProduct")}
          emptyLabel={t("all")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
        <SearchSelect
          label={t("category")}
          value={draft.category}
          onChange={(category) => setDraft({ ...draft, category })}
          options={categoryOptions}
          placeholder={t("chooseCategory")}
          emptyLabel={t("all")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
        <SearchSelect
          label={t("brand")}
          value={draft.brand}
          onChange={(brand) => setDraft({ ...draft, brand })}
          options={brandOptions}
          placeholder={t("chooseBrand")}
          emptyLabel={t("all")}
          searchLabel={t("search")}
          noMatchLabel={t("noMatches")}
        />
      </FilterDrawer>
      <DataTable
        rows={loading ? [] : rows}
        getRowId={(product) => product.id}
        searchText={(product) =>
          [product.name, product.genericName, product.code, product.category, product.brand, product.unit]
            .filter(Boolean)
            .join(" ")
        }
        selectable
        empty={loading ? t("loadingProducts") : t("noProductsYet")}
        serverPagination={{
          page,
          pageSize,
          total,
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(0);
          },
        }}
        columns={[
          {
            id: "image",
            header: t("image"),
            sortable: true,
            sortValue: (product) => productImages(product)[0] ?? "",
            cell: (product) => <ProductThumb product={product} />,
          },
          { id: "name", header: t("name"), sortable: true, sortValue: (product) => product.name, cell: (product) => product.name },
          {
            id: "genericName",
            header: t("genericName"),
            sortable: true,
            sortValue: (product) => product.genericName ?? "",
            cell: (product) => product.genericName ?? "—",
          },
          { id: "code", header: t("code"), sortable: true, sortValue: (product) => product.code, cell: (product) => product.code },
          {
            id: "category",
            header: t("category"),
            sortable: true,
            sortValue: (product) => product.category ?? "",
            cell: (product) => product.category ?? "—",
          },
          {
            id: "brand",
            header: t("brand"),
            sortable: true,
            sortValue: (product) => product.brand ?? "",
            cell: (product) => product.brand ?? "—",
          },
          {
            id: "price",
            header: t("price"),
            sortable: true,
            sortValue: (product) => product.price,
            cell: (product) => product.price.toFixed(2),
          },
          { id: "unit", header: t("unit"), sortable: true, sortValue: (product) => product.unit, cell: (product) => product.unit },
          {
            id: "quantity",
            header: t("quantity"),
            sortable: true,
            sortValue: (product) => product.totalQty,
            cell: (product) => product.totalQty.toFixed(2),
          },
          {
            id: "action",
            header: t("action"),
            sortable: true,
            cell: (product) => (
              <span className="inline-flex gap-1.5">
                {access.can("products", "view") ? (
                  <RowAction tone="blue" label={t("view")} href={`/products/${product.id}`}>
                    <EyeIcon />
                  </RowAction>
                ) : null}
                {access.can("products", "edit") ? (
                  <RowAction tone="green" label={t("edit")} href={`/products/${product.id}/edit`}>
                    <PencilIcon />
                  </RowAction>
                ) : null}
                {access.can("products", "delete") ? (
                  <RowAction tone="red" label={t("delete")} onClick={() => onDelete(product)}>
                    <CloseIcon />
                  </RowAction>
                ) : null}
              </span>
            ),
          },
        ]}
        toolbar={(visible) => (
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
            <ToolbarButton tone="green" onClick={() => printProducts(visible, t)}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel(visible, t)}>
              <FileIcon /> {t("excel")}
            </ToolbarButton>
            {access.can("products", "create") ? (
              <ToolbarButton
                tone="blueSolid"
                onClick={() => {
                  setImportResult(null);
                  setImportOpen(true);
                }}
              >
                <DownloadIcon /> {t("importProducts")}
              </ToolbarButton>
            ) : null}
            {access.can("products", "create") ? (
              <ToolbarLink tone="purpleSolid" href="/products/new">
                <PlusIcon /> {t("create")}
              </ToolbarLink>
            ) : null}
          </>
        )}
      />
      <ImportModal
        open={importOpen}
        title={t("importProducts")}
        fields={[
          { name: "name", required: true },
          { name: "code", required: true, hint: "code must be not exist already" },
          { name: "category", required: true },
          { name: "brand", required: false },
          { name: "cost", required: true },
          { name: "price", required: true },
          { name: "unit", required: true, hint: "Short name stored on the product, such as pc or kg" },
          { name: "stock_alert", required: false },
          { name: "note", required: false },
        ]}
        sampleName="products-sample.csv"
        sampleCsv={productSample}
        pending={importing}
        result={importResult}
        onClose={() => setImportOpen(false)}
        onImport={(file) => {
          setImporting(true);
          setActionError(null);
          importProducts(file)
            .then((result) => {
              setImporting(false);
              setImportOpen(false);
              setImportResult(null);
              void refresh();
              if (result.created > 0) {
                const skipped = result.errors.length
                  ? ` ${t("importRowsSkipped").replace("{count}", String(result.errors.length))}`
                  : "";
                pushAlert("success", `${t("importedProducts").replace("{count}", String(result.created))}${skipped}`);
              } else {
                pushAlert("error", result.errors[0] ?? t("noProductsImported"));
              }
            })
            .catch((cause: unknown) => {
              setActionError(cause instanceof Error ? cause.message : t("couldNotImportProducts"));
              setImporting(false);
            });
        }}
      />
    </div>
  );
}

const productSample = "name,code,category,brand,cost,price,unit,stock_alert,note\nSample product,SAMPLE-001,Medicine,Acme,10,15,pc,2,\n";

function ProductThumb({ product }: { product: Product }) {
  const src = imageSrc(productImages(product)[0] ?? null);
  if (src) return <img src={src} alt="" className="h-9 w-9 rounded-md object-cover" />;
  return (
    <span className="flex h-9 w-9 items-center justify-center rounded-md border border-[#eee] text-[#d0d0d0]">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="4" y="5" width="16" height="14" rx="2" />
        <circle cx="9" cy="10" r="1.3" />
        <path d="M7 16l3.2-3 2.2 2 2-1.6L18 16" />
      </svg>
    </span>
  );
}

function productRows(products: Product[]) {
  return products.map((product) => [
    product.name,
    product.genericName ?? "",
    product.code,
    product.category ?? "",
    product.brand ?? "",
    product.price.toFixed(2),
    product.unit,
    product.totalQty.toFixed(2),
  ]);
}

function productHeaders(t: (key: string) => string) {
  return [t("name"), t("genericName"), t("code"), t("category"), t("brand"), t("price"), t("unit"), t("quantity")];
}

function printProducts(products: Product[], t: (key: string) => string) {
  void downloadExport({ format: "pdf", title: t("products"), filename: "products.pdf", headers: productHeaders(t), rows: productRows(products) }).catch((error: unknown) =>
    window.alert(error instanceof Error ? error.message : t("couldNotDownloadPdf")),
  );
}

function downloadExcel(products: Product[], t: (key: string) => string) {
  void downloadExport({ format: "excel", title: t("products"), filename: "products.xls", headers: productHeaders(t), rows: productRows(products) }).catch((error: unknown) =>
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

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 4v10" />
      <path d="M8 10.5 12 14.5l4-4" />
      <path d="M5 19h14" />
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

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
