"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LoadingMessage } from "@/components/loading-message";
import { TradeForm } from "@/components/trade-form";

export default function NewPurchasePage() {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingPurchase" />}>
      <NewPurchaseForm />
    </Suspense>
  );
}

function NewPurchaseForm() {
  const params = useSearchParams();
  return (
    <TradeForm
      kind="purchase"
      productId={params.get("product") ?? undefined}
      warehouseId={params.get("warehouse") ?? undefined}
    />
  );
}
