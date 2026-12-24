export const RESERVED_SLUGS = new Set([
  "www",
  "api",
  "app",
  "admin",
  "mail",
  "static",
  "uploads",
  "login",
  "register",
  "tg",
  "cdn",
  "ftp",
  "smtp",
  "imap",
]);

export function defaultTenantSlug() {
  const configured = process.env.NEXT_PUBLIC_DEFAULT_TENANT_SLUG || process.env.DEFAULT_TENANT_SLUG || "";
  return normalizeSlug(configured) ?? "zemen";
}

function isLocalRoot(root: string) {
  return !root || root === "localhost" || root.endsWith(".localhost") || root === "127.0.0.1";
}

/** Public stock apex. A production build must not keep a leftover localhost domain. */
export function stockRootDomain() {
  const configured = (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "").trim().toLowerCase().replace(/^\./, "");
  if (process.env.NODE_ENV === "production" && isLocalRoot(configured)) return "zemenstocks.com";
  return configured;
}

export function slugifyStockName(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export function normalizeSlug(value: string) {
  const slug = value.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return slug;
}

export function slugError(slug: string) {
  if (slug.length < 2) return "Use a stock name with at least two letters or numbers.";
  if (RESERVED_SLUGS.has(slug)) return "That stock address is reserved. Choose a different stock name.";
  return null;
}

export function normalizeEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normalizePhone(value: string) {
  const compact = value.trim().replace(/[^\d+]/g, "");
  const digits = compact.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return compact.startsWith("+") ? `+${digits}` : digits;
}

/** Some tools rewrite zemen.localhost:3000 into zemen-localhost-3000.localhost. */
export function unmangleLocalLabel(label: string, root: string) {
  const local = root === "localhost" || root.endsWith(".localhost");
  if (!local) return label;
  const localhostPort = label.match(/^(.+)-localhost-(\d+)$/);
  if (localhostPort?.[1]) return localhostPort[1];
  const loopbackPort = label.match(/^(.+)-127-0-0-1-(\d+)$/);
  if (loopbackPort?.[1]) return loopbackPort[1];
  return label;
}

export function slugFromHost(host: string | null | undefined, rootDomain: string | null | undefined) {
  if (!host || !rootDomain) return null;
  const hostname = host.split(",")[0]?.trim().split(":")[0]?.toLowerCase() ?? "";
  const root = rootDomain.trim().toLowerCase().replace(/^\./, "");
  if (!hostname || !root || hostname === root || hostname === `www.${root}`) return null;
  const suffix = `.${root}`;
  if (!hostname.endsWith(suffix)) return null;
  const raw = hostname.slice(0, -suffix.length);
  if (!raw || raw.includes(".") || RESERVED_SLUGS.has(raw)) return null;
  const label = unmangleLocalLabel(raw, root);
  if (!label || label.includes(".") || RESERVED_SLUGS.has(label)) return null;
  return normalizeSlug(label);
}

/** True when the browser host is a mangled local stock address that should be canonicalized. */
export function mangledLocalHost(host: string | null | undefined, rootDomain: string | null | undefined) {
  if (!host || !rootDomain) return false;
  const hostname = host.split(",")[0]?.trim().split(":")[0]?.toLowerCase() ?? "";
  const root = rootDomain.trim().toLowerCase().replace(/^\./, "");
  if (!hostname.endsWith(`.${root}`)) return false;
  const raw = hostname.slice(0, -(root.length + 1));
  return unmangleLocalLabel(raw, root) !== raw;
}

export function clientTenantSlug() {
  if (typeof window === "undefined") return null;
  return slugFromHost(window.location.host, stockRootDomain());
}

export async function requestTenantSlug() {
  if (typeof window !== "undefined") return clientTenantSlug();
  const { headers } = await import("next/headers");
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
  return slugFromHost(host, stockRootDomain());
}

function siteRoot() {
  const root = stockRootDomain();
  if (!root) return null;
  const local = root === "localhost" || root.endsWith(".localhost");
  let port = "";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (local && appUrl) {
    try {
      port = new URL(appUrl).port;
    } catch {
      port = "";
    }
  }
  if (!port && local) port = "3000";
  const protocol = local ? "http" : "https";
  return { root, port, protocol };
}

export function apexOrigin() {
  const site = siteRoot();
  if (!site) return null;
  return `${site.protocol}://${site.root}${site.port ? `:${site.port}` : ""}`;
}

export function stockOrigin(slug: string) {
  const site = siteRoot();
  if (!site || !normalizeSlug(slug)) return null;
  return `${site.protocol}://${slug}.${site.root}${site.port ? `:${site.port}` : ""}`;
}
