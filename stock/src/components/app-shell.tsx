"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { PortalSkeleton } from "@/components/portal-skeleton";
import { AccessProvider } from "@/lib/access";
import { authClient } from "@/lib/auth-client";
import { accountDisabledEvent } from "@/lib/http";
import { PackageProvider } from "@/lib/package";
import { isTelegramPath } from "@/lib/telegram";
import { installTelegramRouter } from "@/lib/telegram-router";

// Each frame is its own download, so the landing and sign-in pages do not wait for the portal's code.
const Renderer = dynamic(() => import("@/components/renderer").then((mod) => mod.Renderer), { loading: () => <PortalSkeleton /> });
const TelegramFrame = dynamic(() => import("@/components/telegram-shell").then((mod) => mod.TelegramFrame));
const TelegramRuntime = dynamic(() => import("@/components/telegram-shell").then((mod) => mod.TelegramRuntime));
const TelegramShell = dynamic(() => import("@/components/telegram-shell").then((mod) => mod.TelegramShell));

export function AppShell({
  children,
  initialTelegram = false,
  tenantSlug = null,
}: {
  children: React.ReactNode;
  initialTelegram?: boolean;
  tenantSlug?: string | null;
}) {
  const pathname = usePathname() || "/";
  installTelegramRouter();
  const telegram = isTelegramPath(pathname) || (pathname === "/" && initialTelegram);
  const onApex = !tenantSlug;
  const publicPage = onApex || pathname === "/login" || pathname === "/tg/login" || pathname === "/register";

  if (publicPage) {
    if (!telegram) return children;
    return (
      <TelegramFrame>
        <TelegramRuntime />
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </TelegramFrame>
    );
  }

  if (telegram) {
    return (
      <SessionGate loginTo="/tg/login">
        <PackageProvider>
          <AccessProvider>
            <TelegramRuntime />
            <TelegramShell>{children}</TelegramShell>
          </AccessProvider>
        </PackageProvider>
      </SessionGate>
    );
  }

  return (
    <SessionGate>
      <PackageProvider>
        <AccessProvider>
          <Renderer>{children}</Renderer>
        </AccessProvider>
      </PackageProvider>
    </SessionGate>
  );
}

function SessionGate({ children, loginTo = "/login" }: { children: React.ReactNode; loginTo?: string }) {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();

  useEffect(() => {
    // The API refuses a switched-off account at once. Leaving the page also drops what it had loaded.
    async function leave() {
      await authClient.signOut().catch(() => undefined);
      window.location.replace(`${loginTo}?off=1`);
    }
    window.addEventListener(accountDisabledEvent, leave);
    return () => window.removeEventListener(accountDisabledEvent, leave);
  }, [loginTo]);

  useEffect(() => {
    if (!isPending && !session) router.replace(loginTo);
  }, [isPending, session, router, loginTo]);

  if (!isPending && !session) return <div hidden>{children}</div>;

  return children;
}
