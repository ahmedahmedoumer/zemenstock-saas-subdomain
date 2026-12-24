"use client";

import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { OptionsView } from "@/components/store-catalog-view";

export default function OptionsPage() {
  return (
    <Suspense fallback={<LoadingMessage />}>
      <OptionsView />
    </Suspense>
  );
}
