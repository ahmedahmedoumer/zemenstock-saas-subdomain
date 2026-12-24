"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmHost } from "@/components/confirm-dialog";
import { AppearanceProvider } from "@/lib/appearance";
import type { Language } from "@/lib/i18n";

export function Providers({
  children,
  initialLanguage = "en",
}: {
  children: React.ReactNode;
  initialLanguage?: Language;
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 10 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      <AppearanceProvider initialLanguage={initialLanguage}>
        {children}
        <ConfirmHost />
      </AppearanceProvider>
    </QueryClientProvider>
  );
}
