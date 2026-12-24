"use client";

import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { useSearchParams } from "next/navigation";
import { TradeForm } from "@/components/trade-form";

export default function NewSalePage() {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingSale" />}>
      <NewSaleForm />
    </Suspense>
  );
}

function NewSaleForm() {
  const params = useSearchParams();
  const orderId = params.get("order") ?? undefined;
  const productId = params.get("product") ?? undefined;
  const warehouseId = params.get("warehouse") ?? undefined;
  return (
    <TradeForm
      kind="sale"
      orderId={orderId}
      productId={productId}
      warehouseId={warehouseId}
      heading={orderId ? "Create sale" : undefined}
    />
  );
}
