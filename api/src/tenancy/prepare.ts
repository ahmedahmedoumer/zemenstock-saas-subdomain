import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { DEFAULT_TENANT_ID } from './constants.js';
import { defaultTenantSlug } from './slug.js';

const logger = new Logger('Tenancy');

export async function prepareTenants(dataSource: DataSource) {
  const slug = defaultTenantSlug();
  const name = process.env.ADMIN_NAME?.trim() || 'Zemen Stock';
  const email = (process.env.ADMIN_EMAIL ?? 'admin@zemenstock.local').trim().toLowerCase();
  const found: Array<{ id: string }> = await dataSource.query('select id from tenants where slug = $1 limit 1', [slug]);
  let tenantId = found[0]?.id;
  if (!tenantId) {
    tenantId = DEFAULT_TENANT_ID;
    await dataSource.query(
      `insert into tenants (id, name, slug, phone, email, "ownerEmail", status, "createdAt")
       values ($1, $2, $3, '', $4, $4, 'active', now())`,
      [tenantId, name, slug, email],
    );
  }

  const tables: Array<{ table_name: string }> = await dataSource.query(
    `select table_name from information_schema.columns
     where table_schema = 'public' and column_name = 'tenantId' and table_name <> 'memberships'`,
  );
  for (const table of tables) {
    if (!/^[a-z0-9_]+$/.test(table.table_name)) continue;
    await dataSource.query(`update "${table.table_name}" set "tenantId" = $1 where "tenantId" is null`, [tenantId]);
  }

  await dataSource.query(`
    do $$
    declare item record;
    begin
      for item in
        select con.conname, rel.relname
        from pg_constraint con
        join pg_class rel on rel.oid = con.conrelid
        join pg_namespace nsp on nsp.oid = rel.relnamespace
        where con.contype = 'u'
          and nsp.nspname = 'public'
          and array_length(con.conkey, 1) = 1
          and exists (
            select 1 from information_schema.columns col
            where col.table_schema = 'public'
              and col.table_name = rel.relname
              and col.column_name = 'tenantId'
          )
      loop
        execute format('alter table %I drop constraint %I', item.relname, item.conname);
      end loop;

      for item in
        select idx.relname as index_name
        from pg_index pgix
        join pg_class idx on idx.oid = pgix.indexrelid
        join pg_class rel on rel.oid = pgix.indrelid
        join pg_namespace nsp on nsp.oid = rel.relnamespace
        where nsp.nspname = 'public'
          and pgix.indisunique
          and not pgix.indisprimary
          and pgix.indnkeyatts = 1
          and exists (
            select 1 from information_schema.columns col
            where col.table_schema = 'public'
              and col.table_name = rel.relname
              and col.column_name = 'tenantId'
          )
      loop
        execute format('drop index if exists %I', item.index_name);
      end loop;
    end $$;
  `);

  try {
    const users: Array<{ id: string; email: string }> = await dataSource.query(
      `select id, email from "user" u
       where not exists (select 1 from memberships m where m."userId" = u.id)`,
    );
    for (const user of users) {
      const role = (user.email ?? '').trim().toLowerCase() === email ? 'owner' : 'staff';
      await dataSource.query(
        `insert into memberships (id, "userId", "tenantId", role, "createdAt") values ($1, $2, $3, $4, now())`,
        [randomUUID(), user.id, tenantId, role],
      );
    }
  } catch (error) {
    logger.warn(`Existing logins were not attached to the default stock yet: ${error instanceof Error ? error.message : error}`);
  }

  await restoreOwners(dataSource);

  const tenants: Array<{ id: string; phone: string | null; email: string | null }> = await dataSource.query(
    `select id, phone, email from tenants`,
  );
  for (const tenant of tenants) {
    await ensureTenantDefaults(dataSource, tenant);
  }

  logger.log(`Default stock "${slug}" is ready`);
}

/**
 * Earlier releases cleared the owner flag of every stock but the default one at each start. The
 * membership still says who the owner is, so put the flag back from there.
 */
async function restoreOwners(dataSource: DataSource) {
  const [{ ready }]: Array<{ ready: boolean }> = await dataSource.query(`select to_regclass('public."user"') is not null as ready`);
  if (!ready) return;
  await dataSource.query(`
    update people p set owner = true, "allWarehouses" = true
    from memberships m join "user" u on u.id = m."userId"
    where m.role = 'owner' and p."tenantId" = m."tenantId" and p.role = 'user'
      and lower(trim(p.email)) = lower(trim(u.email)) and (not p.owner or not p."allWarehouses")
  `);
}

async function ensureTenantDefaults(
  dataSource: DataSource,
  tenant: { id: string; phone: string | null; email: string | null },
) {
  await dataSource.query(`alter table banks add column if not exists kind varchar not null default 'bank'`);
  await dataSource.query(`
    create table if not exists units (
      id varchar primary key,
      "tenantId" varchar,
      name varchar not null,
      "shortName" varchar not null,
      "createdAt" timestamptz not null default now()
    )
  `);
  const warehouses: Array<{ id: string }> = await dataSource.query(
    `select id from warehouses where "tenantId" = $1 limit 1`,
    [tenant.id],
  );
  if (!warehouses.length) {
    await dataSource.query(
      `insert into warehouses (id, name, phone, email, "tenantId", "createdAt") values ($1, 'Main warehouse', $2, $3, $4, now())`,
      [randomUUID(), tenant.phone ?? '', tenant.email ?? '', tenant.id],
    );
  }
  const cash: Array<{ id: string }> = await dataSource.query(
    `select id from banks where "tenantId" = $1 and kind = 'cash' limit 1`,
    [tenant.id],
  );
  if (!cash.length) {
    await dataSource.query(
      `insert into banks (id, name, "accountNumber", "openingBalance", kind, "tenantId", "createdAt")
       values ($1, 'Cash', null, 0, 'cash', $2, now())`,
      [randomUUID(), tenant.id],
    );
  }
  await insertPerson(dataSource, tenant.id, 'customer', 'Walk-in customer');
  await insertPerson(dataSource, tenant.id, 'supplier', 'General supplier');
  const units: Array<{ id: string }> = await dataSource.query(
    `select id from units where "tenantId" = $1 and "shortName" = 'pc' limit 1`,
    [tenant.id],
  );
  if (!units.length) {
    await dataSource.query(
      `insert into units (id, name, "shortName", "tenantId", "createdAt") values ($1, 'Piece', 'pc', $2, now())`,
      [randomUUID(), tenant.id],
    );
  }
}

async function insertPerson(dataSource: DataSource, tenantId: string, role: string, name: string) {
  const found: Array<{ id: string }> = await dataSource.query(
    `select id from people where "tenantId" = $1 and role = $2 and lower(name) = lower($3) limit 1`,
    [tenantId, role, name],
  );
  if (found.length) return;
  await dataSource.query(
    `insert into people (id, role, name, phone, email, "warehouseId", "allWarehouses", owner, "tenantId", "createdAt")
     values ($1, $2, $3, null, null, null, false, false, $4, now())`,
    [randomUUID(), role, name, tenantId],
  );
}
