import { NextResponse } from "next/server";
import { auth, pool } from "@/lib/auth";
import { requestOriginAllowed } from "@/lib/origin";

function headers(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  const base = { "Cache-Control": "private, no-store" };
  if (!origin) return base;
  if (process.env.NODE_ENV === "production" && !requestOriginAllowed(origin)) return base;
  return {
    ...base,
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    Vary: "Origin",
  };
}

export function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: headers(request) });
}

/** The stocks the signed-in person belongs to, so an app can open the right one without asking for its name. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ message: "Sign in first." }, { status: 401, headers: headers(request) });
  const found = await pool.query(
    `select t.slug, t.name as "stockName", m.role
     from memberships m join tenants t on t.id = m."tenantId" join "user" u on u.id = m."userId"
     where m."userId" = $1 and t.status = 'active'
       and (m.role = 'owner' or not exists (
         select 1 from people p where p."tenantId" = m."tenantId" and p.role = 'user'
           and lower(trim(p.email)) = lower(trim(u.email)) and p."disabledAt" is not null
       ))
     order by m."createdAt"`,
    [session.user.id],
  );
  return NextResponse.json(found.rows, { headers: headers(request) });
}
