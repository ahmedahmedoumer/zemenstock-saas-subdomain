import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The assistant stays off in every stock until somebody there turns it on. */
export class AssistantSetting1782259680000 implements MigrationInterface {
  name = 'AssistantSetting1782259680000';

  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE "company_settings" ADD COLUMN IF NOT EXISTS "assistantEnabled" boolean NOT NULL DEFAULT false`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`ALTER TABLE "company_settings" DROP COLUMN IF EXISTS "assistantEnabled"`);
  }
}
