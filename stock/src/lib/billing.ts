import { randomUUID } from "node:crypto";
import { pool } from "@/lib/auth";
import { readPackageModules } from "@/lib/package-modules";
import { toClientRecord, type BillingCycle, type ClientRecord } from "@/lib/provision-client";

export type PackageRecord = {
  id: string;
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  trialDays: number;
  modules: string[];
  maxProducts: number | null;
  maxWarehouses: number | null;
  createdAt: string;
};

export type PaymentRecord = {
  id: string;
  tenantId: string;
  clientName: string;
  slug: string;
  packageName: string;
  cycle: BillingCycle;
  amount: number;
  trialEndsAt: string | null;
  expiresAt: string | null;
  status: "trial" | "due" | "paid";
  paidAt: string | null;
  createdAt: string;
};

type PackageInput = {
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  trialDays: number;
  modules: string[];
  maxProducts: number | null;
  maxWarehouses: number | null;
};

let ready: Promise<void> | null = null;

export function ensureBillingTables() {
  if (!ready) {
    ready = (async () => {
      try {
        await createBillingTables();
      } catch (error) {
        ready = null;
        throw error;
      }
    })();
  }
  return ready;
}

/** The API creates these tables too; whichever starts first wins. */
async function createBillingTables() {
  await pool.query(`
      create table if not exists packages (
        id varchar primary key,
        name varchar not null,
        "monthlyPrice" numeric(12,2) not null,
        "yearlyPrice" numeric(12,2) not null,
        "trialDays" integer not null default 0,
        "createdAt" timestamptz not null default now()
      )
    `);
  await pool.query(`
      create table if not exists client_subscriptions (
        id varchar primary key,
        "tenantId" varchar not null unique,
        "packageId" varchar not null,
        cycle varchar not null,
        amount numeric(12,2) not null,
        "trialEndsAt" timestamptz,
        status varchar not null,
        "paidAt" timestamptz,
        "createdAt" timestamptz not null default now()
      )
    `);
  await pool.query(`alter table packages add column if not exists modules jsonb`);
  await pool.query(`alter table packages add column if not exists "maxProducts" integer`);
  await pool.query(`alter table packages add column if not exists "maxWarehouses" integer`);
  await pool.query(`alter table client_subscriptions add column if not exists "expiresAt" timestamptz`);
  // Older DBs created this table without a unique tenantId; ON CONFLICT needs it.
  await pool.query(`
    do $$
    begin
      if not exists (
        select 1
        from pg_constraint
        where conrelid = 'client_subscriptions'::regclass
          and contype in ('u', 'p')
          and pg_get_constraintdef(oid) ilike '%tenantId%'
      ) and not exists (
        select 1
        from pg_indexes
        where tablename = 'client_subscriptions'
          and indexdef ilike '%unique%'
          and indexdef ilike '%tenantId%'
      ) then
        delete from client_subscriptions a
        using client_subscriptions b
        where a.ctid < b.ctid and a."tenantId" = b."tenantId";
        alter table client_subscriptions add constraint client_subscriptions_tenant_id_key unique ("tenantId");
      end if;
    end $$;
  `);
}

function moneyNumber(value: unknown) {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000000) return null;
  return Math.round(amount * 100) / 100;
}

function iso(value: Date | string | null | undefined) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

const packageColumns = `id, name, "monthlyPrice", "yearlyPrice", "trialDays", modules, "maxProducts", "maxWarehouses", "createdAt"`;

/** A trial that was saved before expiry dates existed ends when the trial ends. */
const expiry = `coalesce(s."expiresAt", case when s.status = 'trial' then s."trialEndsAt" end)`;

function mapPackage(row: {
  id: string;
  name: string;
  monthlyPrice: string | number;
  yearlyPrice: string | number;
  trialDays: number;
  modules: unknown;
  maxProducts: number | null;
  maxWarehouses: number | null;
  createdAt: Date | string;
}): PackageRecord {
  return {
    id: row.id,
    name: row.name,
    monthlyPrice: Number(row.monthlyPrice),
    yearlyPrice: Number(row.yearlyPrice),
    trialDays: Number(row.trialDays),
    modules: readPackageModules(row.modules),
    maxProducts: row.maxProducts == null ? null : Number(row.maxProducts),
    maxWarehouses: row.maxWarehouses == null ? null : Number(row.maxWarehouses),
    createdAt: iso(row.createdAt) ?? "",
  };
}

const clientSelect = `
  select t.id, t.name, t.slug, t.phone, t.email, t."ownerEmail", t.status, t."createdAt",
         s.id as "subscriptionId", s."packageId", p.name as "packageName", s.cycle, s.amount, s."trialEndsAt",
         ${expiry} as "expiresAt", s.status as "billingStatus"
  from tenants t
  left join client_subscriptions s on s."tenantId" = t.id
  left join packages p on p.id = s."packageId"
`;

export async function listClients() {
  await ensureBillingTables();
  const result = await pool.query(`${clientSelect} order by t."createdAt" desc, t.name asc`);
  return result.rows.map((row) => toClientRecord(row));
}

export async function getClient(id: string) {
  await ensureBillingTables();
  const result = await pool.query(`${clientSelect} where t.id = $1 limit 1`, [id]);
  return result.rows[0] ? toClientRecord(result.rows[0]) : null;
}

export async function listPackages() {
  await ensureBillingTables();
  const result = await pool.query(`select ${packageColumns} from packages order by "createdAt" desc, name asc`);
  return result.rows.map((row) => mapPackage(row));
}

export async function listPayments(): Promise<PaymentRecord[]> {
  await ensureBillingTables();
  const result = await pool.query(`
    select s.id, s."tenantId", s.cycle, s.amount, s."trialEndsAt", ${expiry} as "expiresAt", s.status, s."paidAt", s."createdAt",
           t.name as "clientName", t.slug, p.name as "packageName"
    from client_subscriptions s
    join tenants t on t.id = s."tenantId"
    join packages p on p.id = s."packageId"
    order by s."createdAt" desc
  `);
  return result.rows.map((row) => ({
    id: String(row.id),
    tenantId: String(row.tenantId),
    clientName: String(row.clientName),
    slug: String(row.slug),
    packageName: String(row.packageName),
    cycle: row.cycle === "yearly" ? "yearly" : "monthly",
    amount: Number(row.amount),
    trialEndsAt: iso(row.trialEndsAt),
    expiresAt: iso(row.expiresAt),
    status: row.status === "paid" || row.status === "due" || row.status === "trial" ? row.status : "due",
    paidAt: iso(row.paidAt),
    createdAt: iso(row.createdAt) ?? "",
  }));
}

/** Blank means no limit. */
function readLimit(value: unknown, label: string): { value: number | null } | { error: string } {
  if (value == null || value === "") return { value: null };
  const count = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 10000000) {
    return { error: `Enter the ${label} limit as a whole number of 1 or more, or leave it blank for no limit.` };
  }
  return { value: count };
}

export function readPackagePayload(payload: {
  name?: unknown;
  monthlyPrice?: unknown;
  yearlyPrice?: unknown;
  trialDays?: unknown;
  modules?: unknown;
  maxProducts?: unknown;
  maxWarehouses?: unknown;
}): PackageInput | { error: string } {
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const monthlyPrice = moneyNumber(payload.monthlyPrice);
  const yearlyPrice = moneyNumber(payload.yearlyPrice);
  const trialDays = typeof payload.trialDays === "number" ? payload.trialDays : Number(payload.trialDays);
  if (name.length < 2 || name.length > 60) return { error: "Enter a package name." };
  if (monthlyPrice == null) return { error: "Enter the monthly price." };
  if (yearlyPrice == null) return { error: "Enter the yearly price." };
  if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 365) {
    return { error: "Enter the free trial in days, from 0 to 365." };
  }
  const maxProducts = readLimit(payload.maxProducts, "product");
  if ("error" in maxProducts) return maxProducts;
  const maxWarehouses = readLimit(payload.maxWarehouses, "warehouse");
  if ("error" in maxWarehouses) return maxWarehouses;
  return {
    name,
    monthlyPrice,
    yearlyPrice,
    trialDays,
    modules: readPackageModules(payload.modules),
    maxProducts: maxProducts.value,
    maxWarehouses: maxWarehouses.value,
  };
}

export async function createPackage(input: PackageInput) {
  await ensureBillingTables();
  const result = await pool.query(
    `insert into packages (id, name, "monthlyPrice", "yearlyPrice", "trialDays", modules, "maxProducts", "maxWarehouses", "createdAt")
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, now())
     returning ${packageColumns}`,
    [randomUUID(), input.name, input.monthlyPrice, input.yearlyPrice, input.trialDays, JSON.stringify(input.modules), input.maxProducts, input.maxWarehouses],
  );
  return mapPackage(result.rows[0]);
}

/** Clients already on the package get the new modules and limits on their next request. */
export async function updatePackage(id: string, input: PackageInput) {
  await ensureBillingTables();
  const result = await pool.query(
    `update packages set name = $2, "monthlyPrice" = $3, "yearlyPrice" = $4, "trialDays" = $5,
            modules = $6::jsonb, "maxProducts" = $7, "maxWarehouses" = $8
     where id = $1
     returning ${packageColumns}`,
    [id, input.name, input.monthlyPrice, input.yearlyPrice, input.trialDays, JSON.stringify(input.modules), input.maxProducts, input.maxWarehouses],
  );
  return result.rows[0] ? mapPackage(result.rows[0]) : null;
}

/**
 * A first package starts the trial, or waits for the first payment when there is none.
 * Moving a client to another package keeps the dates and the payment state they already have.
 */
export async function assignClientPackage(tenantId: string, packageId: string, cycle: BillingCycle): Promise<{ error: string } | { client: ClientRecord }> {
  await ensureBillingTables();
  const found = await pool.query(`select ${packageColumns} from packages where id = $1 limit 1`, [packageId]);
  const pack = found.rows[0] ? mapPackage(found.rows[0]) : null;
  if (!pack) return { error: "Choose a package." };
  const amount = cycle === "yearly" ? pack.yearlyPrice : pack.monthlyPrice;
  const now = new Date();
  const trialEndsAt = pack.trialDays > 0 ? new Date(now.getTime() + pack.trialDays * 24 * 60 * 60 * 1000) : null;
  const status = pack.trialDays > 0 ? "trial" : amount === 0 ? "paid" : "due";
  const expiresAt = status === "trial" ? trialEndsAt : status === "due" ? now : null;
  await pool.query(
    `insert into client_subscriptions (id, "tenantId", "packageId", cycle, amount, "trialEndsAt", "expiresAt", status, "paidAt", "createdAt")
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
     on conflict ("tenantId") do update set
       "packageId" = excluded."packageId",
       cycle = excluded.cycle,
       amount = excluded.amount`,
    [randomUUID(), tenantId, pack.id, cycle, amount, trialEndsAt, expiresAt, status, status === "paid" ? now : null],
  );
  const client = await getClient(tenantId);
  if (!client) return { error: "That client was not found." };
  return { client };
}

/** Sets the day the client's package stops working. Null leaves a paid package open-ended. */
export async function setClientExpiry(tenantId: string, expiresAt: Date | null): Promise<{ error: string } | { client: ClientRecord }> {
  await ensureBillingTables();
  const result = await pool.query(`update client_subscriptions set "expiresAt" = $2 where "tenantId" = $1 returning id`, [tenantId, expiresAt]);
  if (!result.rowCount) return { error: "Give the client a package before setting when it expires." };
  const client = await getClient(tenantId);
  if (!client) return { error: "That client was not found." };
  return { client };
}

/** Records a payment and moves the expiry one billing period on from today or the current expiry, whichever is later. */
export async function markPaymentPaid(subscriptionId: string) {
  await ensureBillingTables();
  const result = await pool.query(
    `update client_subscriptions s set
       status = 'paid',
       "paidAt" = now(),
       "expiresAt" = greatest(coalesce(${expiry}, now()), now())
         + (case when s.cycle = 'yearly' then interval '1 year' else interval '1 month' end)
     where s.id = $1 and (s.status <> 'paid' or s."expiresAt" is not null or s.amount > 0)
     returning s.id`,
    [subscriptionId],
  );
  if (!result.rowCount) return { error: "That payment is not waiting to be recorded." };
  const payments = await listPayments();
  const payment = payments.find((row) => row.id === subscriptionId);
  if (!payment) return { error: "That payment was not found." };
  return { payment };
}
