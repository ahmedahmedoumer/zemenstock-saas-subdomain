import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { demoSettings, ensureDemoStock } from "@/lib/demo-stock";
import { internalApiToken } from "@/lib/internal-token";
import { appHeaders } from "@/lib/origin";
import { backendBaseUrl } from "@/lib/production";
import { createTryLimit } from "@/lib/try-limit";

const API_URL = backendBaseUrl();
const headers = (request: Request) => appHeaders(request, "GET, DELETE, OPTIONS");
const passwordTries = createTryLimit(5, 10 * 60_000);

function answer(request: Request, body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: headers(request) });
}

/** The API holds the stock's data and files, so it does the work. This route only decides who may ask. */
async function askApi(request: Request, userId: string, method: "GET" | "DELETE", body?: object) {
  try {
    const response = await fetch(`${API_URL}/internal/accounts/${encodeURIComponent(userId)}`, {
      method,
      headers: { "content-type": "application/json", "x-internal-token": internalApiToken() },
      body: body && JSON.stringify(body),
      cache: "no-store",
    });
    const result: unknown = await response.json().catch(() => ({ message: "Could not reach your account. Try again in a moment." }));
    return answer(request, result, response.status);
  } catch {
    return answer(request, { message: "Cannot reach the server. The connection failed." }, 502);
  }
}

export function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: headers(request) });
}

/** What closing this account would delete. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return answer(request, { message: "Sign in first." }, 401);
  return askApi(request, session.user.id, "GET");
}

/** Closes the account. A stolen or forgotten session is not enough, so the password is asked again. */
export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return answer(request, { message: "Sign in first." }, 401);
  const body = (await request.json().catch(() => null)) as { password?: unknown; stocks?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password : "";
  const stocks = Array.isArray(body?.stocks) ? body.stocks.filter((slug): slug is string => typeof slug === "string") : null;
  if (!password || !stocks) return answer(request, { message: "Enter your password." }, 400);
  if (!passwordTries.allow(session.user.id)) {
    return answer(request, { message: "Too many wrong passwords. Try again in 10 minutes." }, 429);
  }
  try {
    await auth.api.verifyPassword({ body: { password }, headers: request.headers });
  } catch {
    return answer(request, { message: "That password is not right." }, 403);
  }
  passwordTries.clear(session.user.id);
  const closed = await askApi(request, session.user.id, "DELETE", { stocks });
  // Anyone may try this with the demo login, so a fresh demo shop takes the place of the deleted one.
  if (closed.ok && session.user.email.toLowerCase() === demoSettings()?.email) void ensureDemoStock();
  return closed;
}
