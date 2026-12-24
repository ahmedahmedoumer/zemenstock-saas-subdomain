import type { Metadata } from "next";
import { Noto_Sans_Ethiopic, Nunito } from "next/font/google";
import { cookies, headers } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { Providers } from "@/components/providers";
import { isTelegramPath } from "@/lib/telegram";
import { requestTenantSlug } from "@/lib/tenant";
import "./globals.css";

function languageFromCookie(value: string | undefined) {
  const code = (value ?? "en").trim().toLowerCase();
  return code || "en";
}

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  weight: ["300", "400", "600", "700", "800", "900"],
  style: ["normal", "italic"],
  display: "swap",
});

const ethiopic = Noto_Sans_Ethiopic({
  variable: "--font-ethiopic",
  subsets: ["ethiopic"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Zemen Stock",
  description: "Stock dashboard and product catalog",
  icons: {
    icon: [
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/icon.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

async function Shell({ children }: { children: ReactNode }) {
  const pathname = (await headers()).get("x-pathname") ?? "/";
  const tenantSlug = await requestTenantSlug();
  return (
    <AppShell initialTelegram={isTelegramPath(pathname)} tenantSlug={tenantSlug}>
      {children}
    </AppShell>
  );
}

async function LanguageProviders({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const initialLanguage = languageFromCookie(cookieStore.get("zemen-language")?.value);
  return (
    <Providers initialLanguage={initialLanguage}>
      <Suspense fallback={null}>
        <Shell>{children}</Shell>
      </Suspense>
    </Providers>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${nunito.variable} ${ethiopic.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full" suppressHydrationWarning>
        <Suspense
          fallback={
            <Providers initialLanguage="en">
              <Suspense fallback={null}>{children}</Suspense>
            </Providers>
          }
        >
          <LanguageProviders>{children}</LanguageProviders>
        </Suspense>
      </body>
    </html>
  );
}
