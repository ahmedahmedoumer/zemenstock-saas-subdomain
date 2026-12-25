import { NextResponse } from "next/server";
import { auth, pool } from "@/lib/auth";
import { appHeaders } from "@/lib/origin";

const headers = (request: Request) => appHeaders(request, "GET, OPTIONS");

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
