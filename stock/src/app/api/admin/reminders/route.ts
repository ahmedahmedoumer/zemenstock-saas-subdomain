import { NextResponse } from "next/server";
import { listClients } from "@/lib/billing";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { fillReminder } from "@/lib/reminder-message";
import { createReminders, listReminders } from "@/lib/sms-reminders";

export async function GET(request: Request) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;
  return NextResponse.json({ reminders: await listReminders() });
}

export async function POST(request: Request) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;

  let payload: { message?: unknown; clientIds?: unknown };
  try {
    payload = (await request.json()) as { message?: unknown; clientIds?: unknown };
  } catch {
    return NextResponse.json({ message: "Send the reminder text and the clients who should receive it." }, { status: 400 });
  }

  const template = typeof payload.message === "string" ? payload.message.trim() : "";
  const clientIds = Array.isArray(payload.clientIds) ? payload.clientIds.filter((id): id is string => typeof id === "string" && id.length > 0) : [];
  if (template.length < 2 || template.length > 480) {
    return NextResponse.json({ message: "Write a reminder between 2 and 480 characters." }, { status: 400 });
  }
  if (clientIds.length === 0 || clientIds.length > 500) {
    return NextResponse.json({ message: "Choose at least one client." }, { status: 400 });
  }

  const wanted = new Set(clientIds);
  const clients = (await listClients()).filter((client) => wanted.has(client.id) && client.phone.trim());
  if (clients.length === 0) {
    return NextResponse.json({ message: "None of the selected clients have a phone number." }, { status: 400 });
  }

  const reminders = await createReminders(
    clients.map((client) => ({
      tenantId: client.id,
      name: client.name,
      phone: client.phone.trim(),
      message: fillReminder(template, client).slice(0, 640),
    })),
  );
  return NextResponse.json({ reminders }, { status: 201 });
}
