import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { existsSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import { DataSource, type EntityManager } from 'typeorm';
import { DEFAULT_TENANT_ID } from '../tenancy/constants.js';
import { forgetTenant } from '../tenancy/lookup.js';

type Stock = { id: string; slug: string; name: string; role: string; otherOwners: number };

export type AccountSummary = {
  email: string;
  /** Closing the account deletes these with everything in them. */
  owned: { slug: string; name: string }[];
  /** Closing the account only takes the person off the staff list here. */
  joined: { slug: string; name: string }[];
};

/** Filled by triggers while the other tables empty, so they go after them. */
const WRITTEN_BY_TRIGGERS = ['stock_movements', 'sync_changes'];

const FILE_COLUMNS: [table: string, column: string][] = [
  ['products', 'imageUrl'],
  ['products', 'imageUrls'],
  ['store_categories', 'imageUrl'],
  ['store_brands', 'imageUrl'],
  ['store_collections', 'imageUrl'],
  ['store_banners', 'imageUrl'],
  ['transactions', 'payslipUrl'],
];

@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(private readonly dataSource: DataSource) {}

  async summary(userId: string): Promise<AccountSummary> {
    const { email, owned, joined } = await this.read(this.dataSource.manager, userId);
    const shown = (stock: Stock) => ({ slug: stock.slug, name: stock.name });
    return { email, owned: owned.map(shown), joined: joined.map(shown) };
  }

  /**
   * Deletes a login for good. A stock nobody else owns goes with it. `expected` is the list the person
   * agreed to lose, so a stock that became theirs since then is never deleted unseen.
   */
  async close(userId: string, expected: string[]) {
    const { slugs, files } = await this.dataSource.transaction(async (manager) => {
      await manager.query('select id from "user" where id = $1 for update', [userId]);
      const { email, owned, joined } = await this.read(manager, userId);
      const slugs = owned.map((stock) => stock.slug);
      if ([...slugs].sort().join() !== [...new Set(expected)].sort().join()) {
        throw new ConflictException('The list of stocks has changed. Check it and try again.');
      }
      const files: string[] = [];
      for (const stock of owned) files.push(...(await this.deleteStock(manager, stock.id, userId)));
      for (const stock of joined) await this.leaveStock(manager, stock.id, email);
      await manager.query('delete from memberships where "userId" = $1', [userId]);
      await this.deleteLogins(manager, [userId]);
      return { slugs, files: await this.unused(manager, files) };
    });
    for (const slug of slugs) forgetTenant(this.dataSource, slug);
    for (const file of files) this.removeFile(file);
    return { ok: true };
  }

  private async read(manager: EntityManager, userId: string) {
    const [user]: { email: string }[] = await manager.query('select email from "user" where id = $1', [userId]);
    if (!user) throw new NotFoundException('This account does not exist.');
    const stocks: Stock[] = await manager.query(
      `select t.id, t.slug, t.name, m.role,
              (select count(*)::int from memberships o where o."tenantId" = t.id and o.role = 'owner' and o."userId" <> $1) as "otherOwners"
       from memberships m join tenants t on t.id = m."tenantId"
       where m."userId" = $1 order by m."createdAt"`,
      [userId],
    );
    const admin = (process.env.ADMIN_EMAIL ?? 'admin@zemenstock.local').trim().toLowerCase();
    const owned = stocks.filter((stock) => stock.role === 'owner' && !stock.otherOwners);
    if (user.email.trim().toLowerCase() === admin || owned.some((stock) => stock.id === DEFAULT_TENANT_ID)) {
      throw new ConflictException('This account runs Zemen Stock itself and cannot be deleted here.');
    }
    return { email: user.email, owned, joined: stocks.filter((stock) => !owned.includes(stock)) };
  }

  /** Empties every table that has a tenant, so a table added later is covered as well. */
  private async deleteStock(manager: EntityManager, tenantId: string, ownerId: string) {
    await manager.query('select id from tenants where id = $1 for update', [tenantId]);
    const files = await this.filesOf(manager, tenantId);
    const members: { userId: string }[] = await manager.query(
      'select "userId" from memberships where "tenantId" = $1 and "userId" <> $2',
      [tenantId, ownerId],
    );
    const found: { name: string }[] = await manager.query(
      `select c.table_name as name from information_schema.columns c
       join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
       where c.table_schema = current_schema() and c.column_name = 'tenantId' and t.table_type = 'BASE TABLE'
       order by c.table_name`,
    );
    const tables = found.map((table) => table.name);
    const last = WRITTEN_BY_TRIGGERS.filter((name) => tables.includes(name));
    for (const table of [...tables.filter((name) => !last.includes(name)), ...last]) {
      await manager.query(`delete from "${table}" where "tenantId" = $1`, [tenantId]);
    }
    await manager.query('delete from tenants where id = $1', [tenantId]);
    // Staff keep their login only when it still opens another stock.
    if (members.length) {
      const orphans: { id: string }[] = await manager.query(
        `select u.id from "user" u where u.id = any($1) and lower(u.email) <> $2
         and not exists (select 1 from memberships m where m."userId" = u.id)`,
        [members.map((member) => member.userId), (process.env.ADMIN_EMAIL ?? 'admin@zemenstock.local').trim().toLowerCase()],
      );
      await this.deleteLogins(manager, orphans.map((orphan) => orphan.id));
    }
    return files;
  }

  /** The stock keeps who made its sales. How to reach that person, and their way in, are removed. */
  private async leaveStock(manager: EntityManager, tenantId: string, email: string) {
    await manager.query(
      `update people set email = null, phone = null, "telegramUsername" = null, "disabledAt" = coalesce("disabledAt", now())
       where "tenantId" = $1 and role = 'user' and lower(trim(email)) = lower(trim($2))`,
      [tenantId, email],
    );
  }

  /** Sessions and passwords belong to the sign-in service, which removes them with the user. */
  private async deleteLogins(manager: EntityManager, ids: string[]) {
    if (!ids.length) return;
    await manager.query('delete from "session" where "userId" = any($1)', [ids]);
    await manager.query('delete from "user" where id = any($1)', [ids]);
  }

  private async filesOf(manager: EntityManager, tenantId: string) {
    const files = new Set<string>();
    for (const [table, column] of FILE_COLUMNS) {
      const rows: { value: string | string[] | null }[] = await manager.query(
        `select "${column}" as value from "${table}" where "tenantId" = $1 and "${column}" is not null`,
        [tenantId],
      );
      for (const { value } of rows) {
        for (const url of Array.isArray(value) ? value : [value]) {
          if (typeof url === 'string' && url.startsWith('/uploads/')) files.add(url);
        }
      }
    }
    return [...files];
  }

  private async unused(manager: EntityManager, files: string[]) {
    if (!files.length) return files;
    const used = new Set<string>();
    for (const [table, column] of FILE_COLUMNS) {
      const text = column === 'imageUrls' ? `jsonb_array_elements_text(case when jsonb_typeof("${column}") = 'array' then "${column}" else '[]' end)` : `"${column}"`;
      const rows: { url: string }[] = await manager.query(
        `select distinct url from (select ${text} as url from "${table}") as saved where url = any($1)`,
        [files],
      );
      for (const row of rows) used.add(row.url);
    }
    return files.filter((file) => !used.has(file));
  }

  private removeFile(url: string) {
    const folder = url.startsWith('/uploads/payslips/') ? 'uploads/payslips' : 'uploads';
    const file = join(process.cwd(), folder, basename(url));
    try {
      if (existsSync(file)) unlinkSync(file);
    } catch (error) {
      this.logger.error(`Could not remove ${file}`, error instanceof Error ? error.stack : undefined);
    }
  }
}
