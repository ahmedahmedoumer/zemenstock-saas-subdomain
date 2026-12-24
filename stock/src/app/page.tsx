import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardView } from "@/components/dashboard-view";
import { LandingSite } from "@/components/landing-site";
import { LoadingMessage } from "@/components/loading-message";
import { requestTenantSlug } from "@/lib/tenant";

export async function generateMetadata(): Promise<Metadata> {
  const slug = await requestTenantSlug();
  if (slug) return { title: "Zemen Stock" };
  return {
    title: "Zemen Stock — Create your business stock",
    description: "Register a unique business name and open that stock on its own subdomain.",
  };
}

async function HomeContent() {
  const slug = await requestTenantSlug();
  if (!slug) return <LandingSite />;
  return <DashboardView />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<LoadingMessage />}>
      <HomeContent />
    </Suspense>
  );
}
