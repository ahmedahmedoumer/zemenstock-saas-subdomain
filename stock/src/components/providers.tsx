"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { ConfirmHost } from "@/components/confirm-dialog";
import { AppearanceProvider } from "@/lib/appearance";
import type { Language } from "@/lib/i18n";
import { getQueryClient } from "@/lib/query-client";

export function Providers({
  children,
  initialLanguage = "en",
}: {
  children: React.ReactNode;
  initialLanguage?: Language;
}) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <AppearanceProvider initialLanguage={initialLanguage}>
        {children}
        <ConfirmHost />
      </AppearanceProvider>
    </QueryClientProvider>
  );
}
