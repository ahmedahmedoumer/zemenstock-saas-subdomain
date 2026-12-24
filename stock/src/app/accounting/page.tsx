"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";

const AccountingView = dynamic(() => import("@/components/accounting-view").then((mod) => mod.AccountingView), {
  loading: () => <LoadingMessage messageKey="loadingAccounting" />,
});

export default function AccountingPage() {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingEllipsis" />}>
      <AccountingView />
    </Suspense>
  );
}
