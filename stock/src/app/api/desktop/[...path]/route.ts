import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { auth, pool } from "@/lib/auth";
import { currentRelease, releaseFile } from "@/lib/desktop-release";
import { membershipOf } from "@/lib/membership";
import { accountDisabledMessage, staffOfMembership } from "@/lib/membership-rules";
import { slugFromHost, stockRootDomain } from "@/lib/tenant";

const privately = { "Cache-Control": "private, no-store" };

function refuse(message: string, status: number, code?: string) {
  return NextResponse.json(code ? { code, message } : { message }, { status, headers: privately });
}

/**
 * The person must be signed in with an account that is on. On a stock's address they must belong to that
 * stock. The installed app asks on the main address, where belonging to any active stock is enough.
 */
async function refusal(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return refuse("Sign in first.", 401);
  const slug = slugFromHost(request.headers.get("x-forwarded-host") ?? request.headers.get("host"), stockRootDomain());
  if (!slug) {
    const found = await pool.query(
      `select 1 from memberships m join tenants t on t.id = m."tenantId" join "user" u on u.id = m."userId" ${staffOfMembership}
       where m."userId" = $1 and t.status = 'active' and (m.role = 'owner' or p."disabledAt" is null) limit 1`,
      [session.user.id],
    );
    return found.rowCount ? null : refuse("This account does not belong to an active stock.", 403);
  }
  const tenant = await pool.query<{ id: string }>(`select id from tenants where slug = $1 and status = 'active' limit 1`, [slug]);
  const member = tenant.rows[0] ? await membershipOf(session.user.id, tenant.rows[0].id) : undefined;
  if (member?.disabled) return refuse(accountDisabledMessage, 401, "account_disabled");
  return member ? null : refuse("This account is not a member of this stock.", 403);
}

/** /info tells the portal what there is, /download is the newest installer, and /updates/* is for the installed app. */
export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const refused = await refusal(request);
  if (refused) return refused;
  const { path } = await context.params;

  if (path.length === 1 && path[0] === "info") {
    const release = await currentRelease();
    return NextResponse.json(release ? { version: release.version, size: release.size } : { version: null }, { headers: privately });
  }

  let found = null;
  if (path.length === 1 && path[0] === "download") found = await currentRelease();
  if (path.length === 2 && path[0] === "updates") found = await releaseFile(path[1]);
  if (!found) return refuse("The Windows app is not on this server yet.", 404);

  const file = createReadStream(found.file);
  request.signal.addEventListener("abort", () => file.destroy());
  return new NextResponse(Readable.toWeb(file) as ReadableStream, {
    headers: {
      ...privately,
      "Content-Type": found.name.endsWith(".yml") ? "text/yaml; charset=utf-8" : "application/octet-stream",
      "Content-Length": String(found.size),
      "Last-Modified": found.changed.toUTCString(),
      ...(found.name.endsWith(".exe") ? { "Content-Disposition": `attachment; filename="${found.name}"` } : {}),
    },
  });
}
