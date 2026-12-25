"use client";

import { useEffect } from "react";
import { ProductForm } from "@/components/product-form";
import { Product, Warehouse, getProduct, } from "@/lib/api";
import { useAccess } from "@/lib/access";
import { cachedWarehouses } from "@/lib/queries";
import { useAppearance } from "@/lib/appearance";
import { usePageStore } from "@/lib/use-page-store";

export function ProductEditor({ id }: { id?: string }) {
  const access = useAccess();
  const { t } = useAppearance();
  const [{ warehouses, product, error }, set] = usePageStore(() => ({
    warehouses: null as Warehouse[] | null,
    product: null as Product | null,
    error: null as string | null,
  }));

  useEffect(() => {
    let active = true;
    const requests: Promise<unknown>[] = [cachedWarehouses()];
    if (id) requests.push(getProduct(id));
    Promise.all(requests)
      .then((result) => {
        if (!active) return;
        set({ warehouses: result[0] as Warehouse[] });
        if (id) set({ product: result[1] as Product });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        set({ error: cause instanceof Error ? cause.message : t("couldNotOpenForm") });
      });
    return () => {
      active = false;
    };
  }, [id, t, set]);

  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!warehouses || (id && !product)) {
    return <p className="text-sm text-zinc-400">{t("loadingProductForm")}</p>;
  }
  // Saving an existing product rewrites the alerts of every warehouse, so it needs the whole list.
  const choices = id ? warehouses : warehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id));
  return <ProductForm warehouses={choices} product={product ?? undefined} />;
}
