import { randomUUID } from "node:crypto";
import { pool } from "@/lib/auth";
import { defaultTenantSlug } from "@/lib/tenant";

const DEFAULT_TENANT_ID = "00000000-0000-4000-8000-000000000001";

export async function attachUnassignedUsers() {
  const slug = defaultTenantSlug();
  const email = (process.env.ADMIN_EMAIL ?? "admin@zemenstock.local").trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim() || "Zemen Stock";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(`select id from tenants where slug = $1 limit 1`, [slug]);
    let tenantId = existing.rows[0]?.id as string | undefined;
    if (!tenantId) {
      await client.query(
        `insert into tenants (id, name, slug, phone, email, "ownerEmail", status, "createdAt")
         values ($1, $2, $3, '', $4, $4, 'active', now())
         on conflict (slug) do nothing`,
        [DEFAULT_TENANT_ID, name, slug, email],
      );
      const again = await client.query(`select id from tenants where slug = $1 limit 1`, [slug]);
      tenantId = again.rows[0]?.id as string | undefined;
    }
    if (!tenantId) {
      await client.query("ROLLBACK");
      return;
    }
    const users = await client.query(
      `select id, email from "user" u where not exists (select 1 from memberships m where m."userId" = u.id)`,
    );
    for (const user of users.rows as Array<{ id: string; email: string }>) {
      const role = (user.email ?? "").trim().toLowerCase() === email ? "owner" : "staff";
      await client.query(
        `insert into memberships (id, "userId", "tenantId", role, "createdAt") values ($1, $2, $3, $4, now())`,
        [randomUUID(), user.id, tenantId, role],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Default stock membership was not updated:", error);
  } finally {
    client.release();
  }
}

export async function createStockRecords(input: {
  stockName: string;
  slug: string;
  phone: string;
  email: string;
  ownerEmail: string;
  userId: string;
}) {
  const client = await pool.connect();
  const tenantId = randomUUID();
  try {
    await client.query("BEGIN");
    await client.query(
      `insert into tenants (id, name, slug, phone, email, "ownerEmail", status, "createdAt")
       values ($1, $2, $3, $4, $5, $6, 'active', now())`,
      [tenantId, input.stockName, input.slug, input.phone, input.email, input.ownerEmail],
    );
    await client.query(
      `insert into memberships (id, "userId", "tenantId", role, "createdAt") values ($1, $2, $3, 'owner', now())`,
      [randomUUID(), input.userId, tenantId],
    );
    await client.query(`alter table banks add column if not exists kind varchar not null default 'bank'`);
    await client.query(`
      create table if not exists units (
        id varchar primary key,
        "tenantId" varchar,
        name varchar not null,
        "shortName" varchar not null,
        "createdAt" timestamptz not null default now()
      )
    `);
    const warehouseId = randomUUID();
    await client.query(
      `insert into warehouses (id, name, phone, email, "tenantId", "createdAt") values ($1, 'Main warehouse', $2, $3, $4, now())`,
      [warehouseId, input.phone, input.email, tenantId],
    );
    await client.query(
      `insert into banks (id, name, "accountNumber", "openingBalance", kind, "tenantId", "createdAt")
       values ($1, 'Cash', null, 0, 'cash', $2, now())`,
      [randomUUID(), tenantId],
    );
    await client.query(
      `insert into people (id, role, name, phone, email, "warehouseId", "allWarehouses", owner, "tenantId", "createdAt")
       values ($1, 'user', $2, $3, $4, $5, true, true, $6, now())`,
      [randomUUID(), input.stockName, input.phone, input.ownerEmail, warehouseId, tenantId],
    );
    await client.query(
      `insert into people (id, role, name, phone, email, "warehouseId", "allWarehouses", owner, "tenantId", "createdAt")
       values ($1, 'customer', 'Walk-in customer', null, null, null, false, false, $2, now())`,
      [randomUUID(), tenantId],
    );
    await client.query(
      `insert into people (id, role, name, phone, email, "warehouseId", "allWarehouses", owner, "tenantId", "createdAt")
       values ($1, 'supplier', 'General supplier', null, null, null, false, false, $2, now())`,
      [randomUUID(), tenantId],
    );
    await client.query(
      `insert into units (id, name, "shortName", "tenantId", "createdAt") values ($1, 'Piece', 'pc', $2, now())`,
      [randomUUID(), tenantId],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteAuthUser(userId: string) {
  await pool.query(`delete from "session" where "userId" = $1`, [userId]);
  await pool.query(`delete from "account" where "userId" = $1`, [userId]);
  await pool.query(`delete from "user" where id = $1`, [userId]);
}
