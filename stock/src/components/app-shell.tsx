"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Renderer } from "@/components/renderer";
import { TelegramFrame, TelegramRuntime, TelegramShell } from "@/components/telegram-shell";
import { AccessProvider } from "@/lib/access";
import { authClient } from "@/lib/auth-client";
import { PackageProvider } from "@/lib/package";
import { isTelegramPath } from "@/lib/telegram";
import { installTelegramRouter } from "@/lib/telegram-router";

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
    if (!isPending && !session) router.replace(loginTo);
  }, [isPending, session, router, loginTo]);

  if (!isPending && !session) return <div hidden>{children}</div>;

  return children;
}
