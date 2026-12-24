import { NextResponse } from "next/server";
import { assignClientPackage, listClients } from "@/lib/billing";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { provisionClient, readClientPayload, type BillingCycle, type ClientPayload } from "@/lib/provision-client";
import { pool } from "@/lib/auth";

export async function GET(request: Request) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;
  return NextResponse.json({ clients: await listClients() });
}

export async function POST(request: Request) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;

  let payload: ClientPayload & { packageId?: unknown; cycle?: unknown };
  try {
    payload = (await request.json()) as ClientPayload & { packageId?: unknown; cycle?: unknown };
  } catch {
    return NextResponse.json({ message: "Send the business name, phone, emails, password, and package." }, { status: 400 });
  }

  const input = readClientPayload(payload);
  if ("error" in input) return NextResponse.json({ message: input.error }, { status: 400 });
  const packageId = typeof payload.packageId === "string" ? payload.packageId : "";
  const cycle: BillingCycle | "" = payload.cycle === "yearly" || payload.cycle === "monthly" ? payload.cycle : "";
  if (!packageId || !cycle) return NextResponse.json({ message: "Choose a package and monthly or yearly billing." }, { status: 400 });

  const created = await provisionClient(input, request.headers);
  if (!created.ok) return NextResponse.json({ message: created.message }, { status: created.status });

  const tenant = await pool.query(`select id from tenants where slug = $1 limit 1`, [created.client.slug]);
  const tenantId = tenant.rows[0]?.id as string | undefined;
  if (!tenantId) return NextResponse.json({ message: "The client was created, but the package could not be attached." }, { status: 500 });

  const assigned = await assignClientPackage(tenantId, packageId, cycle);
  if ("error" in assigned) return NextResponse.json({ message: assigned.error, slug: created.client.slug }, { status: 400 });
  return NextResponse.json({ client: assigned.client, ...created.client }, { status: 201 });
}
