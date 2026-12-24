"use client";

import { useEffect, useState } from "react";
import { ProductForm } from "@/components/product-form";
import { Product, Warehouse, getProduct, getWarehouses } from "@/lib/api";
import { useAppearance } from "@/lib/appearance";

export function ProductEditor({ id }: { id?: string }) {
  const { t } = useAppearance();
  const [warehouses, setWarehouses] = useState<Warehouse[] | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const requests: Promise<unknown>[] = [getWarehouses()];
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
  return <ProductForm warehouses={warehouses} product={product ?? undefined} />;
}
