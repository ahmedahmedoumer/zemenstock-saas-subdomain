import { auth } from "@/lib/auth";
import { createStockRecords, deleteAuthUser } from "@/lib/tenant-store";
import { normalizeEmail, normalizePhone, slugError, slugifyStockName, stockOrigin } from "@/lib/tenant";

export type BillingCycle = "monthly" | "yearly";
export type BillingStatus = "trial" | "due" | "paid";

export type ClientRecord = {
  id: string;
  name: string;
  slug: string;
  phone: string;
  email: string;
  ownerEmail: string;
  status: string;
  createdAt: string;
  url: string | null;
  subscriptionId: string | null;
  packageId: string | null;
  packageName: string | null;
  cycle: BillingCycle | null;
  amount: number | null;
  trialEndsAt: string | null;
  expiresAt: string | null;
  billingStatus: BillingStatus | null;
};

type RawClient = {
  id: string;
  name: string;
  slug: string;
  phone: string | null;
  email: string;
  ownerEmail: string;
  status: string;
  createdAt: Date | string;
  subscriptionId?: string | null;
  packageId?: string | null;
  packageName?: string | null;
  cycle?: string | null;
  amount?: string | number | null;
  trialEndsAt?: Date | string | null;
  expiresAt?: Date | string | null;
  billingStatus?: string | null;
};

function iso(value: Date | string | null | undefined) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

export function toClientRecord(row: RawClient): ClientRecord {
  const cycle = row.cycle === "monthly" || row.cycle === "yearly" ? row.cycle : null;
  const billingStatus = row.billingStatus === "trial" || row.billingStatus === "due" || row.billingStatus === "paid" ? row.billingStatus : null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    phone: row.phone ?? "",
    email: row.email,
    ownerEmail: row.ownerEmail,
    status: row.status,
    createdAt: iso(row.createdAt) ?? "",
    url: stockOrigin(row.slug),
    subscriptionId: row.subscriptionId ?? null,
    packageId: row.packageId ?? null,
    packageName: row.packageName ?? null,
    cycle,
    amount: row.amount == null || row.amount === "" ? null : Number(row.amount),
    trialEndsAt: iso(row.trialEndsAt),
    expiresAt: iso(row.expiresAt),
    billingStatus,
  };
}

export type ClientPayload = {
  stockName?: unknown;
  phone?: unknown;
  email?: unknown;
  ownerEmail?: unknown;
  password?: unknown;
};

export function readClientPayload(payload: ClientPayload) {
  const stockName = typeof payload.stockName === "string" ? payload.stockName.trim() : "";
  const phone = normalizePhone(typeof payload.phone === "string" ? payload.phone : "");
  const email = normalizeEmail(typeof payload.email === "string" ? payload.email : "");
  const ownerEmail = normalizeEmail(typeof payload.ownerEmail === "string" ? payload.ownerEmail : "") ?? email;
  const password = typeof payload.password === "string" ? payload.password : "";
  const slug = slugifyStockName(stockName);
  const slugProblem = slugError(slug);

  if (stockName.length < 2 || stockName.length > 80) return { error: "Enter the business name." };
  if (slugProblem) return { error: slugProblem };
  if (!phone) return { error: "Enter a phone number with 8 to 15 digits." };
  if (!email) return { error: "Enter the business email." };
  if (!ownerEmail) return { error: "Enter the owner email." };
  if (password.length < 8) return { error: "Use a password of at least 8 characters." };
  return { stockName, phone, email, ownerEmail, password, slug };
}

export async function provisionClient(
  input: { stockName: string; slug: string; phone: string; email: string; ownerEmail: string; password: string },
  requestHeaders: Headers,
) {
  const headers = new Headers(requestHeaders);
  headers.delete("cookie");

  let userId = "";
  try {
    const signedUp = await auth.api.signUpEmail({
      body: { name: input.stockName, email: input.ownerEmail, password: input.password },
      headers,
    });
    userId = signedUp.user?.id ?? "";
    if (!userId) throw new Error("Could not create the owner account.");
    await createStockRecords({
      stockName: input.stockName,
      slug: input.slug,
      phone: input.phone,
      email: input.email,
      ownerEmail: input.ownerEmail,
      userId,
    });
  } catch (error) {
    if (userId) await deleteAuthUser(userId).catch(() => undefined);
    const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : "";
    const message = error instanceof Error ? error.message : "Could not create the client.";
    if (code === "23505" || /already|exists|unique/i.test(message)) {
      return { ok: false as const, status: 409, message: "That address or owner email already exists. Try another name." };
    }
    // A database error describes our tables, which says nothing to the person and too much to anyone else.
    if (code) {
      console.error("Could not create the client", error);
      return { ok: false as const, status: 500, message: "Could not create the stock. Try again in a moment." };
    }
    return { ok: false as const, status: 400, message: message || "Could not create the client." };
  }

  return {
    ok: true as const,
    client: {
      slug: input.slug,
      stockName: input.stockName,
      ownerEmail: input.ownerEmail,
      url: stockOrigin(input.slug),
    },
  };
}
