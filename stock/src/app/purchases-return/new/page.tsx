import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { ReturnForm } from "@/components/return-form";

export default function NewPurchaseReturnPage() {
  return (
    <Suspense fallback={<LoadingMessage />}>
      <ReturnForm kind="purchase" />
    </Suspense>
  );
}
