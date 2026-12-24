import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Every change to a stock balance leaves a row in stock_movements. The database writes it, in the
 * same transaction as the change, so no code path can move stock without a record of it. The API names
 * the document behind the change in `app.stock_source`, which lasts until the transaction ends.
 */
export class StockMovements1782259440000 implements MigrationInterface {
  name = 'StockMovements1782259440000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE IF NOT EXISTS "stock_movements" (
        "id" bigserial NOT NULL,
        "tenantId" character varying,
        "productId" character varying NOT NULL,
        "warehouseId" character varying NOT NULL,
        "change" numeric(14,2) NOT NULL,
        "balance" numeric(14,2) NOT NULL,
        "kind" character varying NOT NULL,
        "undo" boolean NOT NULL DEFAULT false,
        "sourceId" character varying,
        "reference" character varying,
        "createdById" character varying,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "PK_57a26b190618550d8e65fb860e7" PRIMARY KEY ("id")
      )`);
    await runner.query(`CREATE INDEX IF NOT EXISTS "IDX_stock_movements_tenant_created" ON "stock_movements" ("tenantId", "createdAt")`);
    await runner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_stock_movements_tenant_product" ON "stock_movements" ("tenantId", "productId", "createdAt")`,
    );
    // What was already on the shelves. From here on, the movements of a product add up to its balance.
    await runner.query(`
      INSERT INTO "stock_movements" ("tenantId", "productId", "warehouseId", "change", "balance", "kind")
      SELECT "tenantId", "productId", "warehouseId", "qty", "qty", 'start' FROM "stocks" WHERE "qty" <> 0`);
    await runner.query(`
      CREATE OR REPLACE FUNCTION record_stock_movement() RETURNS trigger LANGUAGE plpgsql AS $body$
      DECLARE
        line record;
        moved numeric;
        source jsonb;
      BEGIN
        IF TG_OP = 'DELETE' THEN
          line := OLD;
          moved := -OLD."qty";
        ELSIF TG_OP = 'INSERT' THEN
          line := NEW;
          moved := NEW."qty";
        ELSE
          line := NEW;
          moved := NEW."qty" - OLD."qty";
        END IF;
        IF moved IS NULL OR moved = 0 THEN
          RETURN NULL;
        END IF;
        source := coalesce(nullif(current_setting('app.stock_source', true), ''), '{}')::jsonb;
        INSERT INTO "stock_movements"
          ("tenantId", "productId", "warehouseId", "change", "balance", "kind", "undo", "sourceId", "reference", "createdById")
        VALUES (
          line."tenantId", line."productId", line."warehouseId", moved,
          CASE WHEN TG_OP = 'DELETE' THEN 0 ELSE line."qty" END,
          coalesce(source->>'kind', 'other'), coalesce((source->>'undo')::boolean, false),
          source->>'id', source->>'reference', source->>'actor'
        );
        RETURN NULL;
      END
      $body$`);
    await runner.query(`DROP TRIGGER IF EXISTS "stock_movement" ON "stocks"`);
    await runner.query(
      `CREATE TRIGGER "stock_movement" AFTER INSERT OR UPDATE OF "qty" OR DELETE ON "stocks"
       FOR EACH ROW EXECUTE FUNCTION record_stock_movement()`,
    );
  }

  async down(runner: QueryRunner) {
    await runner.query(`DROP TRIGGER IF EXISTS "stock_movement" ON "stocks"`);
    await runner.query('DROP FUNCTION IF EXISTS record_stock_movement()');
    await runner.query('DROP TABLE "stock_movements"');
  }
}
