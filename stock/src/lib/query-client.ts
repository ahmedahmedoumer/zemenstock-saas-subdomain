import { QueryClient } from "@tanstack/react-query";

function create() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
      },
    },
  });
}

let browserClient: QueryClient | undefined;

/** One cache for the whole browser tab. The server gets a new one each time, so two people never share it. */
export function getQueryClient() {
  if (typeof window === "undefined") return create();
  browserClient ??= create();
  return browserClient;
}
