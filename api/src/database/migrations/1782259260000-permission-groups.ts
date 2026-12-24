import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Roles used to be saved in each browser. They now belong to the stock. */
export class PermissionGroups1782259260000 implements MigrationInterface {
  name = 'PermissionGroups1782259260000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE IF NOT EXISTS "permission_groups" (
        "tenantId" character varying NOT NULL,
        "id" character varying NOT NULL,
        "name" character varying NOT NULL,
        "description" character varying NOT NULL DEFAULT '',
        "permissions" jsonb NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_95886713c62d5894b69ba75f284" PRIMARY KEY ("tenantId", "id")
      )
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE "permission_groups"');
  }
}
