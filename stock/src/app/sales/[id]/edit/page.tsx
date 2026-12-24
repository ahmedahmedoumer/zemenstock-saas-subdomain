import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { TradeForm } from "@/components/trade-form";

export default function EditSalePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingSale" />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TradeForm kind="sale" documentId={id} />;
}
