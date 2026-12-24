import type { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = ['sales', 'purchases'];

/** Reports read sales and purchases by the day on the document. */
export class ReportDates1782259620000 implements MigrationInterface {
  name = 'ReportDates1782259620000';

  async up(runner: QueryRunner) {
    for (const table of TABLES) await runner.query(`CREATE INDEX IF NOT EXISTS "IDX_${table}_tenant_date" ON "${table}" ("tenantId", "date")`);
  }

  async down(runner: QueryRunner) {
    for (const table of TABLES) await runner.query(`DROP INDEX IF EXISTS "IDX_${table}_tenant_date"`);
  }
}
