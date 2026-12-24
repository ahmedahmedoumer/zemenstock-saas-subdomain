import { NextResponse } from "next/server";
import { pool } from "@/lib/auth";
import { requestOriginAllowed } from "@/lib/origin";
import { normalizeSlug, slugifyStockName } from "@/lib/tenant";

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (process.env.NODE_ENV === "production" && !requestOriginAllowed(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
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
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 2) return fail(request, 400, "Enter the business name from the website.");

  const exactSlug = normalizeSlug(query);
  const fromName = slugifyStockName(query);
  try {
    const found = await pool.query(
      `select name, slug, status from tenants
       where slug = $1 or slug = $2 or lower(name) = lower($3)
       order by case when slug = $1 then 0 when slug = $2 then 1 else 2 end
       limit 1`,
      [exactSlug ?? "", fromName, query],
    );
    const row = found.rows[0] as { name: string; slug: string; status: string } | undefined;
    if (!row) {
      return fail(request, 404, "No stock is registered with that name. Use the same business name as on the website.");
    }
    if (row.status !== "active") return fail(request, 403, "This stock is not active.");
    return NextResponse.json({ slug: row.slug, stockName: row.name }, { headers: cors(request) });
  } catch {
    return fail(request, 500, "Could not look up that stock.");
  }
}
