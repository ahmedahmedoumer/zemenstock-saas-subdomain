import { NextResponse } from "next/server";
import { createPackage, listPackages, readPackagePayload } from "@/lib/billing";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export async function GET(request: Request) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;
  return NextResponse.json({ packages: await listPackages() });
}

export async function POST(request: Request) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;

  let payload: Parameters<typeof readPackagePayload>[0];
  try {
    payload = (await request.json()) as Parameters<typeof readPackagePayload>[0];
  } catch {
    return NextResponse.json({ message: "Send the package name, prices, and free trial." }, { status: 400 });
  }

  const input = readPackagePayload(payload);
  if ("error" in input) return NextResponse.json({ message: input.error }, { status: 400 });
  const created = await createPackage(input);
  return NextResponse.json({ package: created }, { status: 201 });
}
