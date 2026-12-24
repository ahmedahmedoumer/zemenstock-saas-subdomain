import { NextResponse } from "next/server";
import { pool } from "@/lib/auth";
import { requestOriginAllowed } from "@/lib/origin";
import { provisionClient, readClientPayload, type ClientPayload } from "@/lib/provision-client";
import { slugError, slugifyStockName, stockOrigin } from "@/lib/tenant";

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (process.env.NODE_ENV === "production" && !requestOriginAllowed(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
}

function fail(request: Request, status: number, message: string) {
  return NextResponse.json({ message }, { status, headers: cors(request) });
}

export function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: cors(request) });
}

export async function GET(request: Request) {
  const name = new URL(request.url).searchParams.get("name") ?? "";
  const slug = slugifyStockName(name);
  const problem = !slug ? "Use a business name with at least two letters or numbers." : slugError(slug);
  if (!slug || problem) {
    return NextResponse.json(
      { slug: slug || null, available: false, url: null, message: problem },
      { headers: cors(request) },
    );
  }

  try {
    const existing = await pool.query(`select 1 from tenants where slug = $1 limit 1`, [slug]);
    const available = existing.rowCount === 0;
    return NextResponse.json(
      {
        slug,
        available,
        url: stockOrigin(slug),
        message: available ? null : "That address already exists. Try another name.",
      },
      { headers: cors(request) },
    );
  } catch {
    return NextResponse.json(
      { slug, available: null, url: stockOrigin(slug), message: null },
      { headers: cors(request) },
    );
  }
}

export async function POST(request: Request) {
  let payload: ClientPayload;
  try {
    payload = (await request.json()) as ClientPayload;
  } catch {
    return fail(request, 400, "Send the stock name, phone, emails, and password.");
  }

  const input = readClientPayload(payload);
  if ("error" in input) return fail(request, 400, input.error || "Could not create the stock.");

  const created = await provisionClient(input, request.headers);
  if (!created.ok) return fail(request, created.status, created.message);

  return NextResponse.json(
    {
      slug: created.client.slug,
      stockName: created.client.stockName,
      ownerEmail: created.client.ownerEmail,
      url: created.client.url,
    },
    { headers: cors(request) },
  );
}
