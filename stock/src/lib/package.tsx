"use client";

import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { getEntitlements, packageExpiredEvent, type Entitlements } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { isPackageModule } from "@/lib/package-modules";

type PackageValue = {
  /** False until the package has been read, so pages can wait instead of flashing. */
  ready: boolean;
  restricted: boolean;
  packageName: string | null;
  expiresAt: string | null;
  maxProducts: number | null;
  maxWarehouses: number | null;
  /** True when the stock's package leaves this module on. Core pages are always on. */
  has: (moduleId: string) => boolean;
};

const openPackage: PackageValue = {
  ready: true,
  restricted: false,
  packageName: null,
  expiresAt: null,
  maxProducts: null,
  maxWarehouses: null,
  has: () => true,
};

const PackageContext = createContext<PackageValue>(openPackage);

export const entitlementsKey = ["entitlements"] as const;

export function PackageProvider({ children }: { children: React.ReactNode }) {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const signedIn = Boolean(session);
  const query = useQuery({
    queryKey: entitlementsKey,
    queryFn: getEntitlements,
    enabled: signedIn,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: 1,
  });
  const { refetch } = query;

  useEffect(() => {
    const check = () => void refetch();
    window.addEventListener(packageExpiredEvent, check);
    return () => window.removeEventListener(packageExpiredEvent, check);
  }, [refetch]);

  const data: Entitlements | undefined = query.data;
  const loading = sessionPending || (signedIn && query.isPending);

  const value = useMemo<PackageValue>(() => {
    if (loading) return { ...openPackage, ready: false, has: () => false };
    // The API enforces the package on every request, so a failed read only costs the hidden menus.
    if (!data || !data.restricted) return openPackage;
    const modules = new Set(data.modules);
    return {
      ready: true,
      restricted: true,
      packageName: data.packageName,
      expiresAt: data.expiresAt,
      maxProducts: data.maxProducts,
      maxWarehouses: data.maxWarehouses,
      has: (moduleId) => !isPackageModule(moduleId) || modules.has(moduleId),
    };
  }, [data, loading]);

  if (signedIn && data?.expired) {
    return <PackageExpired packageName={data.packageName} expiresAt={data.expiresAt} checking={query.isFetching} onCheck={() => void refetch()} />;
  }

  return <PackageContext.Provider value={value}>{children}</PackageContext.Provider>;
}

export function usePackage() {
  return useContext(PackageContext);
}

function formatDay(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(date);
}

function PackageExpired({
  packageName,
  expiresAt,
  checking,
  onCheck,
}: {
  packageName: string | null;
  expiresAt: string | null;
  checking: boolean;
  onCheck: () => void;
}) {
  const day = formatDay(expiresAt);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f4f6fb] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-[#eef0f6] bg-white p-6 text-center shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-8">
        <p className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#fff6f6] text-2xl font-semibold text-[#ef5350]" aria-hidden>
          !
        </p>
        <h1 className="mt-4 text-xl font-semibold text-zinc-900">Your package has expired</h1>
        <p className="mt-2 text-sm text-zinc-500">
          {packageName ? `The ${packageName} package` : "The package"} for this stock {day ? `ended on ${day}` : "has ended"}. Your records are safe, but
          nothing can be opened or changed until it is renewed.
        </p>
        <p className="mt-2 text-sm text-zinc-500">Contact Zemen Stock to renew it, then check again.</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button type="button" variant="brand" disabled={checking} onClick={onCheck}>
            {checking ? "Checking…" : "Check again"}
          </Button>
          <Button type="button" variant="outline" onClick={() => void authClient.signOut()}>
            Sign out
          </Button>
        </div>
      </section>
    </main>
  );
}
