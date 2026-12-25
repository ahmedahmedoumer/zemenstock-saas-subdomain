"use client";

import { useEffect, useState } from "react";
import { ProductForm } from "@/components/product-form";
import { Product, Warehouse, getProduct, } from "@/lib/api";
import { useAccess } from "@/lib/access";
import { cachedWarehouses } from "@/lib/queries";
import { useAppearance } from "@/lib/appearance";

export function ProductEditor({ id }: { id?: string }) {
  const access = useAccess();
  const { t } = useAppearance();
  const [warehouses, setWarehouses] = useState<Warehouse[] | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const requests: Promise<unknown>[] = [cachedWarehouses()];
    if (id) requests.push(getProduct(id));
    Promise.all(requests)
      .then((result) => {
        if (!active) return;
        setWarehouses(result[0] as Warehouse[]);
        if (id) setProduct(result[1] as Product);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : t("couldNotOpenForm"));
      });
    return () => {
      active = false;
    };
  }, [id, t]);

  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!warehouses || (id && !product)) {
    return <p className="text-sm text-zinc-400">{t("loadingProductForm")}</p>;
  }
  // Saving an existing product rewrites the alerts of every warehouse, so it needs the whole list.
  const choices = id ? warehouses : warehouses.filter((warehouse) => access.allowsWarehouse(warehouse.id));
  return <ProductForm warehouses={choices} product={product ?? undefined} />;
}
