import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export function platformAdminEmail() {
  return (process.env.ADMIN_EMAIL ?? "admin@zemenstock.local").trim().toLowerCase();
}

export async function requirePlatformAdmin(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ message: "Sign in as the platform admin." }, { status: 401 });
  }
  const email = session.user.email?.trim().toLowerCase() ?? "";
  if (email !== platformAdminEmail()) {
    return NextResponse.json({ message: "That account cannot manage clients." }, { status: 403 });
  }
  return null;
}
