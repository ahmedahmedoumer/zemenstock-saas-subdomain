import { NextResponse } from "next/server";
import { markPaymentPaid } from "@/lib/billing";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ message: "That payment was not found." }, { status: 404 });
  }
  const result = await markPaymentPaid(id);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json({ payment: result.payment });
}
