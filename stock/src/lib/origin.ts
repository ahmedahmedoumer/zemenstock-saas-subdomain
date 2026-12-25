import { stockRootDomain } from "@/lib/tenant";

export function requestOriginAllowed(origin: string | null) {
  if (!origin) return false;
  const allowed = configuredOrigins();
  if (allowed.includes(origin)) return true;
  const root = stockRootDomain();
  if (!root) return process.env.NODE_ENV !== "production";
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === root || host.endsWith(`.${root}`);
  } catch {
    return false;
  }
}

function configuredOrigins() {
  const values = [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    ...(process.env.NODE_ENV === "development"
      ? ["http://localhost:3000", "http://127.0.0.1:3000", "http://192.168.1.8:3000", "http://192.168.1.14:3000"]
      : []),
  ];
  return values
    .map((value) => value?.trim().replace(/\/$/, "") ?? "")
    .filter(Boolean);
}

/** For routes the phone and the desktop app call with a session token. */
export function appHeaders(request: Request, methods: string): Record<string, string> {
  const origin = request.headers.get("origin");
  const base = { "Cache-Control": "private, no-store" };
  if (!origin) return base;
  if (process.env.NODE_ENV === "production" && !requestOriginAllowed(origin)) return base;
  return {
    ...base,
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": methods,
    Vary: "Origin",
  };
}
