import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { TradeDetail } from "@/components/trade-detail";

export default function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingPurchase" />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TradeDetail kind="purchase" id={id} />;
}
