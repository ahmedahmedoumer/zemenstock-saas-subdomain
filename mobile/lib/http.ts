import { useAccountStatus } from "@/lib/account-status";
import { apiUrl } from "@/lib/config";
import { sessionToken } from "@/lib/auth-client";
import { requestAccount } from "@/lib/request-account";
import { readTenantSlug } from "@/lib/tenant";

let lastTenantId: string | null = null;

export function lastSeenTenantId() {
  return lastTenantId;
}

/** A phone on a weak network gives up after this long, and the change stays queued. */
const TIMEOUT_MS = 20_000;

/** The server could not be reached, or did not answer in time. Trying again may work. */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NetworkError";
  }
}

export async function request<T>(path: string, init?: RequestInit, timeoutMs = TIMEOUT_MS): Promise<T> {
  const headers = new Headers(init?.headers);
  const token = await sessionToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const slug = await readTenantSlug();
  if (!slug) throw new Error("Enter the stock address.");
  headers.set("x-tenant-slug", slug);
  const account = requestAccount();
  if (account) headers.set("x-account-id", account);
  if (typeof init?.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const cancel = new AbortController();
  const timer = setTimeout(() => cancel.abort(), timeoutMs);
  let response: Response;
  let body: string;
  try {
    response = await fetch(`${apiUrl()}${path}`, { ...init, headers, signal: cancel.signal });
    body = await response.text();
  } catch {
    throw new NetworkError("Cannot reach the server. Check the internet connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  const answered = response.headers.get("x-tenant-slug");
  if (answered && answered !== slug) {
    throw new Error("The server answered for a different stock.");
  }
  const tenantId = response.headers.get("x-tenant-id");
  if (tenantId) lastTenantId = tenantId;
  if (!response.ok) {
    const failure = readFailure(response.status, body);
    if (response.status === 401) useAccountStatus.getState().setOff(failure.code === "account_disabled");
    if (failure.code === "package_expired") for (const listener of expiredListeners) listener();
    throw new ApiError(failure.message, failure.code, response.status);
  }
  useAccountStatus.getState().setOff(false);
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new NetworkError("The server sent an answer the app could not read. Try again.");
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const expiredListeners = new Set<() => void>();

export function onPackageExpired(listener: () => void) {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

function readFailure(status: number, text: string): { message: string; code: string | null } {
  const fallback = `Request failed (${status})`;
  try {
    const body = JSON.parse(text) as { message?: string | string[]; code?: unknown };
    const code = typeof body.code === "string" ? body.code : null;
    if (Array.isArray(body.message)) return { message: body.message.join(", "), code };
    return { message: body.message || fallback, code };
  } catch {
    return { message: fallback, code: null };
  }
}
