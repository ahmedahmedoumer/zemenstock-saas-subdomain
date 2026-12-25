"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useMemo, ViewTransition, type ReactNode } from "react";
import { AppAlerts } from "@/components/app-alerts";
import { AutoHeading } from "@/components/page-heading";
import { PortalSkeleton } from "@/components/portal-skeleton";
import { ResponsiveTables } from "@/components/responsive-tables";
import { AssistantButton } from "@/components/shell/assistant-button";
import { Footer } from "@/components/shell/footer";
import { Header } from "@/components/shell/header";
import { MobileTabs } from "@/components/shell/mobile-tabs";
import { NavigationProgress } from "@/components/shell/navigation-progress";
import { PageBoundary } from "@/components/shell/page-boundary";
import { Sidebar } from "@/components/shell/sidebar";
import { PageGuard, useAccess } from "@/lib/access";
import { StockTexts, useAppearance } from "@/lib/appearance";
import { visiblePrimaryNav } from "@/lib/navigation";
import { useCompanySettings } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";

/** The frame around every page of a stock: header, sidebar, footer, and the tabs at the bottom of a phone. */
export function Renderer({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const access = useAccess();
  const assistant = useCompanySettings().data?.assistantEnabled === true;
  const items = useMemo(() => visiblePrimaryNav().filter((item) => access.canOpenAny(item.modules)), [access]);

  if (!useHydrated()) return <PortalSkeleton />;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <NavigationProgress />
      <AppAlerts />
      <StockTexts />
      <CompanyLanguage />
      <Header showPos={access.canOpen("sales")} />
      <div className="flex min-h-0 flex-1">
        <Sidebar items={items} />
        <div className="flex min-w-0 flex-1 flex-col">
          <ViewTransition default="none" update="page">
          <main className="page-frame min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-24 md:px-8 md:py-7">
            <PageGuard>
              <ResponsiveTables>
                <Suspense fallback={null}>
                  <AutoHeading />
                </Suspense>
                <div key={pathname} className="page-enter">
                  <PageBoundary>{children}</PageBoundary>
                </div>
              </ResponsiveTables>
            </PageGuard>
            <Footer className="mt-8 flex-wrap md:hidden" />
          </main>
          </ViewTransition>
          <Footer className="mx-8 max-md:hidden" />
        </div>
      </div>
      {access.ready && access.inPackage("ai") && assistant ? <AssistantButton /> : null}
      <MobileTabs pathname={pathname} items={items} />
    </div>
  );
}

/** Starts in the language of the stock, until the person picks one. */
function CompanyLanguage() {
  const offerLanguage = useAppearance((state) => state.offerLanguage);
  const language = useCompanySettings().data?.language;
  useEffect(() => {
    if (language) offerLanguage(language);
  }, [language, offerLanguage]);
  return null;
}
