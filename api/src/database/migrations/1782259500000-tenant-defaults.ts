import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * What every stock starts with. The web app calls create_tenant_defaults in the transaction that
 * registers a stock, and the API calls it for older stocks when it starts, so the two cannot differ.
 * It only adds what is missing, so running it again changes nothing.
 */
export class TenantDefaults1782259500000 implements MigrationInterface {
  name = 'TenantDefaults1782259500000';

  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE "company_settings" ADD COLUMN IF NOT EXISTS "language" character varying NOT NULL DEFAULT 'en'`);
    await runner.query(`
      CREATE OR REPLACE FUNCTION create_tenant_defaults(tenant varchar, tenant_phone varchar, tenant_email varchar)
      RETURNS void LANGUAGE plpgsql AS $body$
      BEGIN
        PERFORM 1 FROM tenants WHERE id = tenant FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Stock % does not exist', tenant;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM warehouses WHERE "tenantId" = tenant) THEN
          INSERT INTO warehouses (id, name, phone, email, "tenantId", "createdAt")
          VALUES (gen_random_uuid()::text, 'Main Warehouse', coalesce(tenant_phone, ''), coalesce(tenant_email, ''), tenant, now());
        END IF;

        IF NOT EXISTS (SELECT 1 FROM banks WHERE "tenantId" = tenant AND kind = 'cash') THEN
          INSERT INTO banks (id, name, "accountNumber", "openingBalance", kind, "tenantId", "createdAt")
          VALUES (gen_random_uuid()::text, 'Cash', null, 0, 'cash', tenant, now());
        END IF;

        INSERT INTO people (id, role, name, "allWarehouses", owner, "tenantId", "createdAt")
        SELECT gen_random_uuid()::text, wanted.role, wanted.name, false, false, tenant, now()
        FROM (VALUES ('customer', 'Walk-in customer'), ('supplier', 'General supplier')) AS wanted (role, name)
        WHERE NOT EXISTS (
          SELECT 1 FROM people p WHERE p."tenantId" = tenant AND p.role = wanted.role AND lower(p.name) = lower(wanted.name)
        );

        -- Stocks opened before this one was called pcs keep the pc their products use.
        IF NOT EXISTS (SELECT 1 FROM units WHERE "tenantId" = tenant AND lower("shortName") IN ('pcs', 'pc')) THEN
          INSERT INTO units (id, name, "shortName", "tenantId", "createdAt")
          VALUES (gen_random_uuid()::text, 'Piece', 'pcs', tenant, now());
        END IF;

        IF NOT EXISTS (SELECT 1 FROM store_categories WHERE "tenantId" = tenant) THEN
          INSERT INTO store_categories (id, name, slug, "sortOrder", published, "tenantId", "createdAt")
          VALUES (gen_random_uuid()::text, 'General Category', 'general-category', 0, true, tenant, now());
        END IF;

        IF NOT EXISTS (SELECT 1 FROM store_brands WHERE "tenantId" = tenant) THEN
          INSERT INTO store_brands (id, name, slug, "sortOrder", published, "tenantId", "createdAt")
          VALUES (gen_random_uuid()::text, 'General Brand', 'general-brand', 0, true, tenant, now());
        END IF;

        INSERT INTO company_settings ("tenantId", language) VALUES (tenant, 'en') ON CONFLICT ("tenantId") DO NOTHING;
      END
      $body$`);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP FUNCTION IF EXISTS create_tenant_defaults(varchar, varchar, varchar)');
    await runner.query(`ALTER TABLE "company_settings" DROP COLUMN "language"`);
  }
}
