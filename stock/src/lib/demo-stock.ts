import { pool } from "@/lib/auth";
import { assignClientPackage, createPackage, listPackages } from "@/lib/billing";
import { internalApiToken } from "@/lib/internal-token";
import { allPackageModules } from "@/lib/package-modules";
import { backendBaseUrl } from "@/lib/production";
import { provisionClient } from "@/lib/provision-client";

/**
 * A shop anyone may look around in, such as the people who review the app for a store. The login is known to
 * outsiders, so nothing real belongs in it. DEMO_STOCK=false switches it off.
 */
export function demoSettings(env: Record<string, string | undefined> = process.env) {
  if (env.DEMO_STOCK?.trim().toLowerCase() === "false") return null;
  return {
    slug: "demo",
    stockName: "Zemen Demo",
    phone: "0900000000",
    email: env.DEMO_EMAIL?.trim().toLowerCase() || "demo@gmail.com",
    password: env.DEMO_PASSWORD?.trim() || "demo1234",
  };
}

let running: Promise<void> | null = null;

/** Makes the demo shop and its login when there is none. A shop that is already there keeps its login and records. */
export function ensureDemoStock() {
  running ??= prepare()
    .catch((error) => console.error("The demo shop was not prepared:", error))
    .finally(() => (running = null));
  return running;
}

async function prepare() {
  const demo = demoSettings();
  if (!demo) return;
  await listPackages(); // Makes the package tables when neither app has yet.
  const existing = await pool.query("select 1 from tenants where slug = $1", [demo.slug]);
  if (!existing.rowCount) {
    const made = await provisionClient({ ...demo, ownerEmail: demo.email }, new Headers());
    if (!made.ok) throw new Error(made.message);
    console.log(`Made the demo shop for ${demo.email}`);
  }
  // Another shop may have taken the address first. Only the demo login's own shop is touched.
  const found = await pool.query<{ tenantId: string; userId: string; traded: boolean; hasPackage: boolean }>(
    `select t.id as "tenantId", u.id as "userId",
            exists (select 1 from sales s where s."tenantId" = t.id) or exists (select 1 from purchases p where p."tenantId" = t.id) as traded,
            exists (select 1 from client_subscriptions c where c."tenantId" = t.id) as "hasPackage"
     from memberships m join tenants t on t.id = m."tenantId" join "user" u on u.id = m."userId"
     where t.slug = $1 and lower(u.email) = $2 and m.role = 'owner'`,
    [demo.slug, demo.email],
  );
  const shop = found.rows[0];
  if (!shop) {
    console.warn(`The address "${demo.slug}" belongs to another shop, so there is no demo shop for ${demo.email}`);
    return;
  }
  if (!shop.hasPackage) await givePackage(shop.tenantId);
  if (!shop.traded) await fill(shop.tenantId, demo.slug, shop.userId);
}

/** A free package with no trial is paid for from the start, and nothing ends it. */
async function givePackage(tenantId: string) {
  const known = (await listPackages()).find((pack) => pack.name === "Demo" && pack.monthlyPrice === 0 && pack.trialDays === 0);
  const pack =
    known ??
    (await createPackage({ name: "Demo", monthlyPrice: 0, yearlyPrice: 0, trialDays: 0, modules: allPackageModules, maxProducts: null, maxWarehouses: null }));
  const given = await assignClientPackage(tenantId, pack.id, "yearly");
  if ("error" in given) throw new Error(given.error);
}

const products = [
  { name: "White teff 25 kg", code: "TF25", cost: 2450, price: 2900, opening: 40, bought: 20, sold: 2 },
  { name: "Yirgacheffe coffee 500 g", code: "CF50", cost: 380, price: 520, opening: 60, bought: 30, sold: 3 },
  { name: "Sunflower oil 5 L", code: "OL05", cost: 890, price: 1050, opening: 25, bought: 20, sold: 1 },
];

/** Entered through the API, so the stock, the payments and the reports agree. */
async function fill(tenantId: string, slug: string, userId: string) {
  const base = backendBaseUrl();
  await untilReady(base);
  async function send<T>(method: "GET" | "POST", path: string, body?: object) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        "x-tenant-slug": slug,
        "x-internal-token": internalApiToken(),
        "x-auth-user-id": userId,
      },
      body: body && JSON.stringify(body),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return (await response.json()) as T;
  }

  const [warehouse] = await send<{ id: string }[]>("GET", "/warehouses");
  // An earlier start may have stopped half way.
  const known = await pool.query<{ id: string; code: string }>(`select id, code from products where "tenantId" = $1`, [tenantId]);
  const goods = [];
  for (const product of products) {
    const made =
      known.rows.find((row) => row.code === product.code) ??
      (await send<{ id: string }>("POST", "/products", {
        name: product.name,
        code: product.code,
        unit: "pcs",
        cost: String(product.cost),
        price: String(product.price),
        openings: JSON.stringify([{ warehouseId: warehouse.id, qty: String(product.opening) }]),
      }));
    goods.push({ ...product, id: made.id });
  }
  const supplier = await send<{ id: string }>("POST", "/people", { role: "supplier", name: "Addis Wholesale", phone: "0900000020" });
  const customer = await send<{ id: string }>("POST", "/people", { role: "customer", name: "Hana Tesfaye", phone: "0900000010" });
  const paid = { warehouseId: warehouse.id, date: new Date().toISOString().slice(0, 10), paymentStatus: "paid", paymentMethod: "cash" };
  await send("POST", "/purchases", {
    ...paid,
    partyId: supplier.id,
    lines: goods.map((item) => ({ productId: item.id, qty: item.bought, unitPrice: item.cost })),
  });
  await send("POST", "/sales", {
    ...paid,
    partyId: customer.id,
    lines: goods.map((item) => ({ productId: item.id, qty: item.sold, unitPrice: item.price })),
  });
  console.log("Filled the demo shop with sample records");
}

/** Both apps start together after a reboot. */
async function untilReady(base: string) {
  for (let left = 30; left > 0; left -= 1) {
    const ready = await fetch(`${base}/health`, { cache: "no-store" }).then((response) => response.ok, () => false);
    if (ready) return;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("The API did not answer");
}
