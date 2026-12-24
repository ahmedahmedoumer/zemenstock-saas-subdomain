import { NextResponse } from "next/server";
import { readPackagePayload, updatePackage } from "@/lib/billing";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ message: "That package was not found." }, { status: 404 });
  }

  let payload: Parameters<typeof readPackagePayload>[0];
  try {
    payload = (await request.json()) as Parameters<typeof readPackagePayload>[0];
  } catch {
    return NextResponse.json({ message: "Send the package name, prices, modules, and limits." }, { status: 400 });
  }

  const input = readPackagePayload(payload);
  if ("error" in input) return NextResponse.json({ message: input.error }, { status: 400 });
  const updated = await updatePackage(id, input);
  if (!updated) return NextResponse.json({ message: "That package was not found." }, { status: 404 });
  return NextResponse.json({ package: updated });
}
