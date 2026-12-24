import type { MigrationInterface, QueryRunner } from 'typeorm';

const INDEXES: Array<[name: string, table: string, columns: string]> = [
  ['IDX_sales_tenant_created', 'sales', '"tenantId", "createdAt"'],
  ['IDX_sales_tenant_party', 'sales', '"tenantId", "partyId"'],
  ['IDX_purchases_tenant_created', 'purchases', '"tenantId", "createdAt"'],
  ['IDX_purchases_tenant_party', 'purchases', '"tenantId", "partyId"'],
  ['IDX_transactions_tenant_created', 'transactions', '"tenantId", "createdAt"'],
  ['IDX_transactions_tenant_bank', 'transactions', '"tenantId", "bankId"'],
  ['IDX_products_tenant_created', 'products', '"tenantId", "createdAt"'],
  ['IDX_people_tenant_role', 'people', '"tenantId", "role"'],
  ['IDX_sync_changes_tenant_id', 'sync_changes', '"tenantId", "id"'],
];

const RETURN_TYPE = `case when kind = 'purchase' then 'purchase_return' else 'sale_return' end`;

type Tracked = {
  table: string;
  /** SQL for the name the phone knows the record by. */
  type: string;
  id: string;
  /** Rows that belong to another record. Removing one is a change to that record. */
  part?: boolean;
};

const TRACKED: Tracked[] = [
  { table: 'products', type: `'product'`, id: 'id' },
  { table: 'stocks', type: `'product'`, id: '"productId"', part: true },
  { table: 'warehouses', type: `'warehouse'`, id: 'id' },
  { table: 'people', type: `'person'`, id: 'id' },
  { table: 'units', type: `'unit'`, id: 'id' },
  { table: 'banks', type: `'bank'`, id: 'id' },
  { table: 'sales', type: `'sale'`, id: 'id' },
  { table: 'sale_lines', type: `'sale'`, id: '"documentId"', part: true },
  { table: 'purchases', type: `'purchase'`, id: 'id' },
  { table: 'purchase_lines', type: `'purchase'`, id: '"documentId"', part: true },
  { table: 'transactions', type: `'payment'`, id: 'id' },
  { table: 'adjustments', type: `'stock_adjustment'`, id: 'id' },
  { table: 'adjustment_lines', type: `'stock_adjustment'`, id: '"documentId"', part: true },
  { table: 'transfers', type: `'stock_transfer'`, id: 'id' },
  { table: 'stock_returns', type: RETURN_TYPE, id: 'id' },
  {
    table: 'stock_return_lines',
    type: `(select ${RETURN_TYPE} from stock_returns r where r.id = changed."documentId")`,
    id: '"documentId"',
    part: true,
  },
  { table: 'expenses', type: `'expense'`, id: 'id' },
  { table: 'expense_categories', type: `'expense_category'`, id: 'id' },
  { table: 'company_settings', type: `'settings'`, id: '"tenantId"' },
];

const EVENTS = ['insert', 'update', 'delete'] as const;

/**
 * Phones read what changed from sync_changes. The API used to add those rows itself, and missed every
 * bulk update and delete, so a sale edited or removed on the web stayed as it was on the phone. The
 * database adds them now, in the same transaction as the change, whoever makes it.
 */
export class PhoneSync1782259320000 implements MigrationInterface {
  name = 'PhoneSync1782259320000';

  async up(runner: QueryRunner) {
    for (const [name, table, columns] of INDEXES) await runner.query(`CREATE INDEX IF NOT EXISTS "${name}" ON "${table}" (${columns})`);
    await runner.query(`
      CREATE OR REPLACE FUNCTION record_sync_change() RETURNS trigger LANGUAGE plpgsql AS $body$
      BEGIN
        EXECUTE format(
          'insert into sync_changes ("tenantId", "entityType", "entityId", operation, "createdAt")
           select distinct "tenantId", kind, id, %L, clock_timestamp()
           from (select changed."tenantId", (%s)::text as kind, (%s)::text as id from changed) as rows
           where "tenantId" is not null and kind is not null and id is not null',
          TG_ARGV[2], TG_ARGV[0], TG_ARGV[1]
        );
        RETURN NULL;
      END
      $body$
    `);
    for (const { table, type, id, part } of TRACKED) {
      for (const event of EVENTS) {
        const rows = event === 'delete' ? 'OLD' : 'NEW';
        const operation = event === 'delete' && !part ? 'delete' : 'upsert';
        await runner.query(`DROP TRIGGER IF EXISTS "sync_${event}" ON "${table}"`);
        await runner.query(
          `CREATE TRIGGER "sync_${event}" AFTER ${event} ON "${table}" REFERENCING ${rows} TABLE AS changed
           FOR EACH STATEMENT EXECUTE FUNCTION record_sync_change($$${type}$$, $$${id}$$, '${operation}')`,
        );
      }
    }
  }

  async down(runner: QueryRunner) {
    for (const { table } of TRACKED) {
      for (const event of EVENTS) await runner.query(`DROP TRIGGER IF EXISTS "sync_${event}" ON "${table}"`);
    }
    await runner.query('DROP FUNCTION IF EXISTS record_sync_change()');
    for (const [name] of INDEXES) await runner.query(`DROP INDEX IF EXISTS "${name}"`);
  }
}
