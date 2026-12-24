import { NextResponse } from "next/server";
import { pool } from "@/lib/auth";
import { assignClientPackage, getClient, setClientExpiry } from "@/lib/billing";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import type { BillingCycle } from "@/lib/provision-client";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ message: "That client was not found." }, { status: 404 });
  }

  let body: { status?: unknown; packageId?: unknown; cycle?: unknown; expiresAt?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ message: "Send the client update." }, { status: 400 });
  }

  if ("expiresAt" in body) {
    const when = typeof body.expiresAt === "string" ? new Date(body.expiresAt) : null;
    if (body.expiresAt !== null && (!when || Number.isNaN(when.getTime()))) {
      return NextResponse.json({ message: "Choose the day the package expires." }, { status: 400 });
    }
    const saved = await setClientExpiry(id, when);
    if ("error" in saved) return NextResponse.json({ message: saved.error }, { status: 400 });
    return NextResponse.json({ client: saved.client });
  }

  if (typeof body.packageId === "string") {
    const cycle: BillingCycle | "" = body.cycle === "yearly" || body.cycle === "monthly" ? body.cycle : "";
    if (!cycle) return NextResponse.json({ message: "Choose monthly or yearly billing." }, { status: 400 });
    const assigned = await assignClientPackage(id, body.packageId, cycle);
    if ("error" in assigned) return NextResponse.json({ message: assigned.error }, { status: 400 });
    return NextResponse.json({ client: assigned.client });
  }

  const status = typeof body.status === "string" ? body.status : "";
  if (status !== "active" && status !== "suspended") {
    return NextResponse.json({ message: "Choose active or suspended." }, { status: 400 });
  }

  const updated = await pool.query(`update tenants set status = $1 where id = $2`, [status, id]);
  if (!updated.rowCount) return NextResponse.json({ message: "That client was not found." }, { status: 404 });
  const client = await getClient(id);
  if (!client) return NextResponse.json({ message: "That client was not found." }, { status: 404 });
  return NextResponse.json({ client });
}
