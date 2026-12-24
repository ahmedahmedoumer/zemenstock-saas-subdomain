import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { ReturnForm } from "@/components/return-form";

export default function EditPurchaseReturnPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingMessage />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReturnForm kind="purchase" returnId={id} />;
}