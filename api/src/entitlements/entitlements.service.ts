import { ForbiddenException, Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { currentTenantId } from '../tenancy/context.js';
import { ALL_MODULES, moduleLabel, readModules, type PackageModule } from './modules.js';

export type Entitlements = {
  /** False when the stock has no package, which leaves everything open. */
  restricted: boolean;
  packageName: string | null;
  status: 'trial' | 'due' | 'paid' | null;
  expiresAt: string | null;
  expired: boolean;
  modules: PackageModule[];
  maxProducts: number | null;
  maxWarehouses: number | null;
};

type SubscriptionRow = {
  packageName: string;
  status: string;
  expiresAt: Date | string | null;
  modules: unknown;
  maxProducts: number | string | null;
  maxWarehouses: number | string | null;
};

const OPEN: Entitlements = {
  restricted: false,
  packageName: null,
  status: null,
  expiresAt: null,
  expired: false,
  modules: [...ALL_MODULES],
  maxProducts: null,
  maxWarehouses: null,
};

function limit(value: number | string | null) {
  if (value == null) return null;
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 ? count : null;
}

export function toEntitlements(row: SubscriptionRow | undefined, now = new Date()): Entitlements {
  if (!row) return { ...OPEN, modules: [...ALL_MODULES] };
  const expires = row.expiresAt ? new Date(row.expiresAt) : null;
  const valid = expires && !Number.isNaN(expires.getTime()) ? expires : null;
  return {
    restricted: true,
    packageName: row.packageName,
    status: row.status === 'trial' || row.status === 'due' || row.status === 'paid' ? row.status : null,
    expiresAt: valid ? valid.toISOString() : null,
    expired: valid ? valid.getTime() <= now.getTime() : false,
    modules: readModules(row.modules),
    maxProducts: limit(row.maxProducts),
    maxWarehouses: limit(row.maxWarehouses),
  };
}

/** Refuses a package that has ended, or one that leaves out every one of these modules. */
export function assertPackage(entitlements: Entitlements, modules?: PackageModule[], options: { allowExpired?: boolean } = {}) {
  if (!entitlements.restricted) return;
  if (entitlements.expired && !options.allowExpired) {
    const day = entitlements.expiresAt?.slice(0, 10);
    throw new ForbiddenException({
      statusCode: 403,
      code: 'package_expired',
      message: `This stock's package ended${day ? ` on ${day}` : ''}. Contact Zemen Stock to renew it.`,
    });
  }
  if (!modules?.length || modules.some((id) => entitlements.modules.includes(id))) return;
  throw new ForbiddenException({
    statusCode: 403,
    code: 'module_disabled',
    message: `${moduleLabel(modules[0])} is not included in your package. Contact Zemen Stock to add it.`,
  });
}

@Injectable()
export class EntitlementsService implements OnModuleInit {
  constructor(private readonly dataSource: DataSource) {}

  /** The admin desk creates these tables too; whichever starts first wins. */
  async onModuleInit() {
    await this.dataSource.query(`
      create table if not exists packages (
        id varchar primary key,
        name varchar not null,
        "monthlyPrice" numeric(12,2) not null,
        "yearlyPrice" numeric(12,2) not null,
        "trialDays" integer not null default 0,
        "createdAt" timestamptz not null default now()
      )
    `);
    await this.dataSource.query(`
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
    await this.dataSource.query(`alter table packages add column if not exists modules jsonb`);
    await this.dataSource.query(`alter table packages add column if not exists "maxProducts" integer`);
    await this.dataSource.query(`alter table packages add column if not exists "maxWarehouses" integer`);
    await this.dataSource.query(`alter table client_subscriptions add column if not exists "expiresAt" timestamptz`);
  }

  async current(): Promise<Entitlements> {
    const tenantId = currentTenantId();
    if (!tenantId) return toEntitlements(undefined);
    const rows: SubscriptionRow[] = await this.dataSource.query(
      `select p.name as "packageName", s.status,
              coalesce(s."expiresAt", case when s.status = 'trial' then s."trialEndsAt" end) as "expiresAt",
              p.modules, p."maxProducts", p."maxWarehouses"
       from client_subscriptions s
       join packages p on p.id = s."packageId"
       where s."tenantId" = $1
       limit 1`,
      [tenantId],
    );
    return toEntitlements(rows[0]);
  }

  /** Stops a save that would take the stock past what its package allows. */
  async assertRoom(kind: 'products' | 'warehouses', existing: number, adding = 1) {
    const entitlements = await this.current();
    const allowed = kind === 'products' ? entitlements.maxProducts : entitlements.maxWarehouses;
    if (allowed == null || existing + adding <= allowed) return;
    const noun = kind === 'products' ? 'products' : 'warehouses';
    const detail = adding > 1 ? `You have ${existing} and this would add ${adding}.` : `You already have ${existing}.`;
    throw new ForbiddenException({
      statusCode: 403,
      code: 'limit_reached',
      message: `Your package allows ${allowed} ${noun}. ${detail} Contact Zemen Stock to upgrade.`,
    });
  }
}
