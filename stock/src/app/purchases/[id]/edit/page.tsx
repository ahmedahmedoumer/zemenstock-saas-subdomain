import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { TradeForm } from "@/components/trade-form";

export default function EditPurchasePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingPurchase" />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TradeForm kind="purchase" documentId={id} />;
}
