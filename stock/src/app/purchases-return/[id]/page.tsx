import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { ReturnDetail } from "@/components/return-detail";

export default function PurchaseReturnDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingMessage />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReturnDetail kind="purchase" id={id} />;
}
