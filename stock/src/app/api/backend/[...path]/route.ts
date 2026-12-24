import { NextRequest, NextResponse } from "next/server";
import { auth, pool } from "@/lib/auth";
import { internalApiToken } from "@/lib/internal-token";
import { backendBaseUrl } from "@/lib/production";
import { ensureStaffLogin } from "@/lib/staff-accounts";
import { normalizeSlug, slugFromHost, stockRootDomain } from "@/lib/tenant";

const API_URL = backendBaseUrl();

function resolvedSlug(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return slugFromHost(host, stockRootDomain()) ?? normalizeSlug(request.headers.get("x-tenant-slug") ?? "");
}

function stockJson(body: unknown, status: number, slug: string, tenantId?: string) {
  const headers = new Headers({ "x-tenant-slug": slug });
  if (tenantId) headers.set("x-tenant-id", tenantId);
  return NextResponse.json(body, { status, headers });
}

async function preparePeopleBody(
  request: NextRequest,
  path: string[],
  tenantId: string,
  slug: string,
): Promise<{ body: Uint8Array; error?: never } | { error: NextResponse; body?: never }> {
  const raw = new Uint8Array(await request.arrayBuffer());
  const isCreate = request.method === "POST" && path.length === 1 && path[0] === "people";
  const isUpdate = request.method === "PATCH" && path.length === 2 && path[0] === "people";
  if (!isCreate && !isUpdate) return { body: raw };

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return { body: raw };

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(new TextDecoder().decode(raw)) as Record<string, unknown>;
  } catch {
    return { body: raw };
  }

  const password = typeof payload.password === "string" ? payload.password : null;
  delete payload.password;

  let email = typeof payload.email === "string" ? payload.email.trim() : "";
  let name = typeof payload.name === "string" ? payload.name.trim() : "";
  let previousEmail: string | null = null;
  let isStaffUser = typeof payload.role === "string" && payload.role === "user";

  if (isUpdate) {
    const personId = path[1];
    try {
      const token = internalApiToken();
      const lookup = await fetch(`${backendBaseUrl()}/people`, {
        headers: {
          "x-tenant-slug": slug,
          "x-internal-token": token ?? "",
        },
        cache: "no-store",
      });
      if (lookup.ok) {
        const people = (await lookup.json()) as { id: string; email?: string | null; name?: string; role?: string }[];
        const current = people.find((person) => person.id === personId);
        if (current?.role === "user") {
          isStaffUser = true;
          previousEmail = current.email?.trim() ?? null;
          if (!email) email = previousEmail ?? "";
          if (!name) name = current.name?.trim() ?? "";
        }
      }
    } catch {
      /* fall through with client fields */
    }
  }

  if (isStaffUser) {
    const synced = await ensureStaffLogin({
      email,
      previousEmail,
      name,
      password,
      tenantId,
      requirePassword: isCreate,
    });
    if (synced.error) {
      return { error: stockJson({ message: synced.error }, 400, slug, tenantId) };
    }
  }

  return { body: new TextEncoder().encode(JSON.stringify(payload)) };
}

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const slug = resolvedSlug(request);
  if (!slug) {
    return NextResponse.json({ message: "Open this stock from its address." }, { status: 400 });
  }
  const token = internalApiToken();
  if (!token) {
    return stockJson({ message: "The server is missing INTERNAL_API_TOKEN." }, 500, slug);
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return stockJson({ message: "Your session is not authorized. Sign in again." }, 401, slug);
  }

  const tenant = await pool.query(`select id, status from tenants where slug = $1 limit 1`, [slug]);
  const row = tenant.rows[0] as { id: string; status: string } | undefined;
  if (!row) return stockJson({ message: "This stock address does not exist." }, 404, slug);
  if (row.status !== "active") return stockJson({ message: "This stock is not active." }, 403, slug, row.id);
  const member = await pool.query(`select role from memberships where "userId" = $1 and "tenantId" = $2 limit 1`, [
    session.user.id,
    row.id,
  ]);
  if (!member.rowCount) {
    return stockJson({ message: "This account is not a member of this stock." }, 403, slug, row.id);
  }

  const { path } = await context.params;
  if (path.some((part) => part === ".." || part.includes("\\"))) {
    return stockJson({ message: "That request is not valid." }, 400, slug, row.id);
  }
  const target = `${API_URL}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const actor = request.headers.get("x-actor-id");
  if (actor) headers.set("x-actor-id", actor);
  headers.set("x-tenant-slug", slug);
  headers.set("x-internal-token", token);
  if (path[0] === "store" && path[1] === "admin") {
    const storeKey = process.env.STOREFRONT_ADMIN_KEY?.trim();
    if (storeKey) headers.set("x-store-key", storeKey);
  }

  const init: RequestInit = { method: request.method, headers, cache: "no-store" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    const prepared = await preparePeopleBody(request, path, row.id, slug);
    if (prepared.error) return prepared.error;
    init.body = prepared.body as BodyInit;
  }

  let response: Response;
  try {
    response = await fetch(target, init);
  } catch {
    return stockJson({ message: "Cannot reach the server. The connection failed." }, 502, slug, row.id);
  }

  const outbound = new Headers();
  const responseType = response.headers.get("content-type");
  if (responseType) outbound.set("content-type", responseType);
  const disposition = response.headers.get("content-disposition");
  if (disposition) outbound.set("content-disposition", disposition);
  outbound.set("x-tenant-slug", response.headers.get("x-tenant-slug") || slug);
  const tenantId = response.headers.get("x-tenant-id");
  if (tenantId) outbound.set("x-tenant-id", tenantId);
  return new NextResponse(response.body, { status: response.status, headers: outbound });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
