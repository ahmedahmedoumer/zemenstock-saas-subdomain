import { apiUrl } from "@/lib/config";
import { sessionToken } from "@/lib/auth-client";
import { readTenantSlug } from "@/lib/tenant";

let actorId: string | null = null;
let lastTenantId: string | null = null;

export function setRequestActor(id: string | null) {
  actorId = id;
}

export function lastSeenTenantId() {
  return lastTenantId;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const token = await sessionToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (actorId) headers.set("x-actor-id", actorId);
  const slug = await readTenantSlug();
  if (!slug) throw new Error("Enter the stock address.");
  headers.set("x-tenant-slug", slug);
  if (typeof init?.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const url = apiUrl();
  let response: Response;
  try {
    response = await fetch(`${url}${path}`, { ...init, headers });
  } catch {
    throw new Error(`Cannot reach the server at ${url}. The connection failed.`);
  }
  const answered = response.headers.get("x-tenant-slug");
  if (answered && answered !== slug) {
    throw new Error("The server answered for a different stock.");
  }
  const tenantId = response.headers.get("x-tenant-id");
  if (tenantId) lastTenantId = tenantId;
  if (!response.ok) {
    const failure = await readFailure(response);
    if (failure.code === "package_expired") for (const listener of expiredListeners) listener();
    throw new ApiError(failure.message, failure.code);
  }
  return (await response.json()) as T;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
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

async function readFailure(response: Response): Promise<{ message: string; code: string | null }> {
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
