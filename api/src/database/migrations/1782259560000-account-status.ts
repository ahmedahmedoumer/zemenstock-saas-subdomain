import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Lets an account be switched off, and keeps a record of who changed which account. */
export class AccountStatus1782259560000 implements MigrationInterface {
  name = 'AccountStatus1782259560000';

  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "disabledAt" TIMESTAMP WITH TIME ZONE`);
    await runner.query(`
      CREATE TABLE IF NOT EXISTS "audit_logs" (
        "id" character varying NOT NULL,
        "tenantId" character varying,
        "actorId" character varying,
        "actorName" character varying,
        "action" character varying NOT NULL,
        "entityType" character varying NOT NULL,
        "entityId" character varying NOT NULL,
        "entityName" character varying,
        "details" jsonb,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id")
      )`);
    await runner.query(`CREATE INDEX IF NOT EXISTS "IDX_audit_logs_tenant_created" ON "audit_logs" ("tenantId", "createdAt")`);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE "audit_logs"');
    await runner.query(`ALTER TABLE "people" DROP COLUMN "disabledAt"`);
  }
}
