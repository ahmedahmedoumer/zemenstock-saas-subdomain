"use client";

import Link from "next/link";
import { useEffect } from "react";
import { DataTable } from "@/components/data-table";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { Product, getProduct, imageSrc, money, productImages } from "@/lib/api";
import { usePageStore } from "@/lib/use-page-store";

export function ProductDetail({ id }: { id: string }) {
  const { t } = useAppearance();
  const access = useAccess();
  const [{ product, error }, set] = usePageStore(() => ({
    product: null as Product | null,
    error: null as string | null,
  }));

  useEffect(() => {
    let active = true;
    getProduct(id)
      .then((row) => {
        if (active) set({ product: row });
      })
      .catch((cause: unknown) => {
        if (active) set({ error: cause instanceof Error ? cause.message : t("couldNotLoadThisProduct") });
      });
    return () => {
      active = false;
    };
  }, [id, set]);

  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!product || !access.ready) return <p className="text-sm text-zinc-400">{t("loadingProduct")}</p>;
  if (
    !access.canSeeRecord({
      module: "products",
      warehouseId: product.warehouseId,
      warehouseIds: product.stocks.map((stock) => stock.warehouseId),
      shared: true,
    })
  ) {
    return <NotAuthorized />;
  }

  const images = productImages(product).map((url) => imageSrc(url)).filter((url): url is string => Boolean(url));
  const fields = [
    [t("genericName"), product.genericName ?? "—"],
    [t("code"), product.code],
    [t("price"), money(product.price)],
    [t("cost"), money(product.cost)],
    [t("totalQuantity"), product.totalQty.toFixed(2)],
    [t("unit"), product.unit],
    [t("model"), product.model || "—"],
    [t("barcode"), product.barcodeSymbology || "—"],
    [t("featured"), product.featured ? t("yes") : t("no")],
    [t("category"), product.category ?? "—"],
    [t("brand"), product.brand ?? "—"],
    [t("commission"), commissionLabel(product, t)],
    [t("description"), product.note || "—"],
    [
      t("stockAlertLabel"),
      product.stocks.some((stock) => stock.stockAlert != null)
        ? product.stocks
            .filter((stock) => stock.stockAlert != null)
            .map((stock) => `${stock.warehouseName} ${stock.stockAlert}`)
            .join(", ")
        : product.stockAlert === null
          ? "—"
          : String(product.stockAlert),
    ],
  ];

  return (
    <section className="rounded-2xl border border-[#eef0f6] bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-zinc-400">{t("productDetail")}</p>
          <h1 className="text-xl font-semibold text-zinc-800">{product.name}</h1>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Link href="/products" className={`${outlineButton} justify-center`}>
            {t("back")}
          </Link>
          <Link href={`/products/${product.id}/edit`} className={`${paidButton} justify-center`}>
            {t("edit")}
          </Link>
        </div>
      </div>
      <div className="flex flex-col gap-6 sm:flex-row">
        {images.length ? (
          <div className="flex gap-2">
            {images.map((src, index) => (
              <img key={src} src={src} alt="" className={index === 0 ? "h-28 w-28 rounded-2xl object-cover" : "h-16 w-16 self-end rounded-xl object-cover"} />
            ))}
          </div>
        ) : (
          <span className="flex h-28 w-28 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--theme)_10%,white)] text-sm text-[var(--theme)]">
            {t("noImage")}
          </span>
        )}
        <dl className="grid flex-1 gap-4 sm:grid-cols-2">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-zinc-400">{label}</dt>
              <dd className="mt-1 text-sm font-medium text-zinc-700">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-6">
        <DataTable
          title={t("stockByWarehouse")}
          rows={product.stocks}
          minWidth={480}
          getRowId={(stock) => stock.warehouseId}
          searchText={(stock) => stock.warehouseName}
          columns={[
            {
              id: "warehouse",
              header: t("warehouse"),
              sortable: true,
              sortValue: (stock) => stock.warehouseName,
              cell: (stock) => stock.warehouseName,
            },
            {
              id: "qty",
              header: t("quantity"),
              sortable: true,
              sortValue: (stock) => stock.qty,
              cell: (stock) => stock.qty.toFixed(2),
            },
            {
              id: "alert",
              header: t("stockAlertLabel"),
              sortable: true,
              sortValue: (stock) => stock.stockAlert ?? -1,
              cell: (stock) => (stock.stockAlert == null ? "—" : stock.stockAlert.toFixed(2)),
            },
          ]}
        />
      </div>
    </section>
  );
}

function commissionLabel(product: Product, t: (key: string) => string) {
  if (!product.hasCommission || product.commissionValue == null) return t("no");
  if (product.commissionType === "percent") return `${product.commissionValue}${t("commissionPercentSuffix")}`;
  return money(product.commissionValue);
}

const paidButton =
  "inline-flex items-center rounded-md bg-[#e7f8ee] px-3 py-1.5 text-sm font-medium text-[#1f9d55]";
const outlineButton =
  "inline-flex items-center rounded-md border border-[#b7ebc9] bg-[#f3fbf6] px-3 py-1.5 text-sm font-medium text-[#3dbe74]";
