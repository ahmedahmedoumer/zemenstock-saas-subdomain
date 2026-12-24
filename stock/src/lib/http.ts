import { pushAlert } from "@/lib/alerts";
import { requestTenantSlug } from "@/lib/tenant";

export const packageExpiredEvent = "zemen:package-expired";
/** Sent when the API says this login was switched off, so the app can close itself at once. */
export const accountDisabledEvent = "zemen:account-disabled";

export function backendUrl(path: string) {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (typeof window === "undefined") {
    const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
    return `${origin}/api/backend${normalized}`;
  }
  return `/api/backend${normalized}`;
}

export async function withTenant(headers: Headers) {
  const slug = await requestTenantSlug();
  if (!slug) throw new Error("Open this stock from its address.");
  headers.set("x-tenant-slug", slug);
  return slug;
}

export function sameStock(response: Response, requested: string) {
  const answered = response.headers.get("x-tenant-slug");
  if (answered && answered !== requested) {
    throw new Error("The server answered for a different stock.");
  }
}

export async function readFailure(response: Response): Promise<{ message: string; code: string | null }> {
  const fallback = `Request failed (${response.status})`;
  try {
    const body = (await response.json()) as { message?: string | string[]; code?: unknown };
    const code = typeof body.code === "string" ? body.code : null;
    if (Array.isArray(body.message)) return { message: body.message.join(", "), code };
    return { message: body.message || fallback, code };
  } catch {
    return { message: fallback, code: null };
  }
}

export async function readError(response: Response) {
  return (await readFailure(response)).message;
}

export type RequestOptions = RequestInit & {
  /** When true (default for mutating methods), bypass HTTP cache. GETs default to a short browser cache. */
  noStore?: boolean;
};

function shouldNoStore(method: string | undefined, noStore: boolean | undefined) {
  if (typeof noStore === "boolean") return noStore;
  const verb = (method ?? "GET").toUpperCase();
  return verb !== "GET" && verb !== "HEAD";
}

export async function request<T>(path: string, init?: RequestOptions): Promise<T> {
  const { noStore, ...rest } = init ?? {};
  const headers = new Headers(rest.headers);
  let slug: string;
  try {
    slug = await withTenant(headers);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Open this stock from its address.";
    pushAlert("error", message);
    throw new Error(message);
  }
  let response: Response;
  try {
    response = await fetch(backendUrl(path), {
      credentials: "include",
      cache: shouldNoStore(rest.method, noStore) ? "no-store" : "default",
      ...rest,
      headers,
    });
  } catch {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    const message = offline
      ? "You are offline. Check the connection and try again."
      : "Cannot reach the server. The connection failed.";
    pushAlert(offline ? "offline" : "error", message);
    throw new Error(message);
  }
  try {
    sameStock(response, slug);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The server answered for a different stock.";
    pushAlert("error", message);
    throw new Error(message);
  }
  if (!response.ok) {
    const failure = await readFailure(response);
    if (failure.code === "package_expired") {
      if (typeof window !== "undefined") window.dispatchEvent(new Event(packageExpiredEvent));
      throw new Error(failure.message);
    }
    if (failure.code === "account_disabled") {
      if (typeof window !== "undefined") window.dispatchEvent(new Event(accountDisabledEvent));
      throw new Error(failure.message);
    }
    const raw = failure.message;
    const message = response.status === 401 && raw.startsWith("Request failed") ? "Your session is not authorized. Sign in again." : raw;
    const unauthorized = response.status === 401 || /not authorized|unauthori[sz]ed/i.test(message);
    pushAlert(unauthorized ? "unauthorized" : "error", message);
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
