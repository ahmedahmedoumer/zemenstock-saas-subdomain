import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { authUrl } from "@/lib/config";

const KEY = "zemen-tenant-slug";

export async function readTenantSlug() {
  if (Platform.OS === "web") return typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
  return SecureStore.getItemAsync(KEY);
}

export async function saveTenantSlug(slug: string) {
  if (Platform.OS === "web") {
    localStorage.setItem(KEY, slug);
    return;
  }
  await SecureStore.setItemAsync(KEY, slug);
}

export async function clearTenantSlug() {
  if (Platform.OS === "web") {
    localStorage.removeItem(KEY);
    return;
  }
  await SecureStore.deleteItemAsync(KEY);
}

export function serverUnreachableMessage() {
  if (typeof __DEV__ !== "undefined" && !__DEV__) {
    return `The phone cannot reach ${authUrl()}. Check the internet connection and try again.`;
  }
  return `The phone cannot reach ${authUrl()}. Use the same Wi-Fi as the computer, and keep the stock site running.`;
}

const RESERVED_SLUGS = new Set([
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

export function normalizeStockSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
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

export function slugError(slug: string) {
  if (slug.length < 2) return "Use a stock name with at least two letters or numbers.";
  if (RESERVED_SLUGS.has(slug)) return "That stock address is reserved. Choose a different stock name.";
  return null;
}

export type RegisteredStock = {
  slug: string;
  stockName: string;
  ownerEmail: string;
  url: string | null;
};

export async function registerStock(input: {
  stockName: string;
  phone: string;
  email: string;
  ownerEmail: string;
  password: string;
}) {
  let response: Response;
  try {
    response = await fetch(`${authUrl()}/api/tenants/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    throw new Error(serverUnreachableMessage());
  }
  const body = (await response.json().catch(() => ({}))) as { message?: string | string[] } & Partial<RegisteredStock>;
  if (!response.ok || !body.slug) {
    const message = Array.isArray(body.message) ? body.message.join(", ") : body.message;
    throw new Error(message || "Could not create the stock.");
  }
  await saveTenantSlug(body.slug);
  return body as RegisteredStock;
}

export type MyStock = { slug: string; stockName: string; role: string };

/** The stocks the signed-in person belongs to, or null from a server too old to say. */
export async function myStocks(): Promise<MyStock[] | null> {
  const { sessionToken } = await import("@/lib/auth-client");
  let response: Response;
  try {
    response = await fetch(`${authUrl()}/api/tenants/mine`, { headers: { Authorization: `Bearer ${await sessionToken()}` } });
  } catch {
    throw new Error(serverUnreachableMessage());
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Could not find your stock. Try again.");
  return (await response.json()) as MyStock[];
}

export type StockNameCheck = {
  slug: string | null;
  available: boolean | null;
  url: string | null;
  message: string | null;
};

export async function checkStockName(name: string, signal?: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(`${authUrl()}/api/tenants/register?name=${encodeURIComponent(name.trim())}`, { signal });
  } catch (reason) {
    if (reason instanceof Error && reason.name === "AbortError") throw reason;
    throw new Error(serverUnreachableMessage());
  }
  const body = (await response.json().catch(() => ({}))) as Partial<StockNameCheck>;
  return {
    slug: body.slug ?? null,
    available: body.available ?? null,
    url: body.url ?? null,
    message: body.message ?? null,
  } satisfies StockNameCheck;
}

export async function findStock(name: string) {
  let response: Response;
  try {
    response = await fetch(`${authUrl()}/api/tenants/lookup?q=${encodeURIComponent(name.trim())}`);
  } catch {
    throw new Error(serverUnreachableMessage());
  }
  const body = (await response.json().catch(() => ({}))) as { message?: string | string[]; slug?: string; stockName?: string };
  if (!response.ok || !body.slug) {
    const message = Array.isArray(body.message) ? body.message.join(", ") : body.message;
    throw new Error(message || "No stock is registered with that name.");
  }
  return { slug: body.slug, stockName: body.stockName || name.trim() };
}
