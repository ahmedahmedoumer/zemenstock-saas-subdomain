import { auth } from "@/lib/auth";
import { requestOriginAllowed } from "@/lib/origin";
import { toNextJsHandler } from "better-auth/next-js";

const handler = toNextJsHandler(auth);

function corsOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  if (process.env.NODE_ENV !== "production" || requestOriginAllowed(origin)) return origin;
  return null;
}

/** Expo web signs in from another origin, so the browser needs these headers. */
function withCors(request: Request, response: Response) {
  const origin = corsOrigin(request);
  if (!origin) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Credentials", "true");
  headers.set("Access-Control-Expose-Headers", "set-auth-token");
  headers.append("Vary", "Origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function GET(request: Request) {
  return withCors(request, await handler.GET(request));
}

export async function POST(request: Request) {
  return withCors(request, await handler.POST(request));
}

export function OPTIONS(request: Request) {
  const requested = request.headers.get("access-control-request-headers") ?? "content-type";
  return withCors(
    request,
    new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Headers": requested,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      },
    }),
  );
}
