import { getSessionCookie } from "better-auth/cookies";
import { NextRequest, NextResponse } from "next/server";
import { isStorefrontPage, storefrontEnabled } from "@/lib/storefront";
import { apexOrigin, mangledLocalHost, slugFromHost, stockOrigin, stockRootDomain } from "@/lib/tenant";

/** Belong to the main site whichever stock address they are opened on. */
const mainSiteOnly = new Set(["/register", "/admin", "/privacy", "/delete-account"]);
const apexPages = new Set(["/", ...mainSiteOnly]);

function continueWithPath(request: NextRequest, slug: string | null) {
  const headers = new Headers(request.headers);
  headers.set("x-pathname", request.nextUrl.pathname);
  if (slug) headers.set("x-tenant-slug", slug);
  else headers.delete("x-tenant-slug");
  return NextResponse.next({ request: { headers } });
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const root = stockRootDomain();
  const hostname = host?.split(",")[0]?.trim().split(":")[0]?.toLowerCase() ?? "";
  if (root && hostname === `www.${root}`) {
    const target = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${root}`);
    return NextResponse.redirect(target, 308);
  }
  if (!storefrontEnabled() && isStorefrontPage(pathname)) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  const slug = slugFromHost(host, root);

  // Cursor/dev tools sometimes rewrite zemen.localhost:3000 → zemen-localhost-3000.localhost
  if (slug && mangledLocalHost(host, root)) {
    const origin = stockOrigin(slug);
    if (origin) {
      const target = new URL(pathname + request.nextUrl.search, origin);
      const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target.toString()}"><title>Zemen Stock</title></head><body><script>location.replace(${JSON.stringify(target.toString())})</script></body></html>`;
      return new NextResponse(html, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
      });
    }
  }

  if (!slug) {
    if (pathname === "/login" || pathname === "/tg/login") return apexLoginMissing(request);
    if (apexPages.has(pathname)) return continueWithPath(request, null);
    const url = new URL("/", request.url);
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (mainSiteOnly.has(pathname)) {
    const sent = sendToApex(pathname);
    if (sent) return sent;
  }

  const open = pathname === "/login" || pathname === "/tg/login";
  if (open) return continueWithPath(request, slug);

  if (!getSessionCookie(request)) {
    const telegram = pathname === "/tg" || pathname.startsWith("/tg/");
    const url = new URL(telegram ? "/tg/login" : "/login", request.url);
    if (pathname !== "/" && pathname !== "/tg") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return continueWithPath(request, slug);
}

/** Client sign-in lives on the stock subdomain. The main host has no login page. */
function apexLoginMissing(request: NextRequest) {
  const root = stockRootDomain() || "localhost";
  const host = request.headers.get("host") ?? root;
  const port = host.includes(":") ? host.slice(host.indexOf(":")) : "";
  const example = `your-name.${root}${port}/login`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Not found</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f4f6fb;font-family:Arial,sans-serif;color:#27272a"><main style="max-width:28rem;padding:2rem;text-align:center"><p style="margin:0;font-size:0.8rem;font-weight:700;letter-spacing:0.08em;color:#7c5cfc">404</p><h1 style="margin:0.6rem 0 0;font-size:1.5rem">Not found</h1><p style="margin:0.8rem 0 0;line-height:1.5;color:#71717a">Sign in on the business address, such as ${example}.</p><p style="margin:1.2rem 0 0"><a href="/" style="color:#7c5cfc">Back to the main site</a></p></main></body></html>`;
  return new NextResponse(html, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function sendToApex(path: string) {
  const origin = apexOrigin();
  if (!origin) return null;
  const href = new URL(path, origin).toString();
  const local = origin.startsWith("http://localhost") || origin.startsWith("http://127.0.0.1");
  if (!local) return NextResponse.redirect(href);
  // Next collapses localhost redirects from a *.localhost host into a relative
  // path, which would send this request back to the tenant. A document
  // navigation leaves the subdomain instead.
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${href}"><title>Zemen Stock</title></head><body><script>location.replace(${JSON.stringify(href)})</script></body></html>`;
  return new NextResponse(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
