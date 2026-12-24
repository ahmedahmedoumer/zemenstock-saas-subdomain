import { NextResponse } from "next/server";
import { listClients, listPackages, listPayments } from "@/lib/billing";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export async function GET(request: Request) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;
  const [clients, packages, payments] = await Promise.all([listClients(), listPackages(), listPayments()]);
  return NextResponse.json({ clients, packages, payments });
}
