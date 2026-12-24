import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { TransferForm } from "@/components/transfer-view";

export default function NewTransferPage() {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingForm" />}>
      <TransferForm />
    </Suspense>
  );
}
