import type { MigrationInterface, QueryRunner } from 'typeorm';

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "sale_draft_lines" ("id" character varying NOT NULL, "tenantId" character varying, "documentId" character varying NOT NULL, "productId" character varying NOT NULL, "qty" numeric(14,2) NOT NULL, "unitPrice" numeric(14,2) NOT NULL, "discount" numeric(14,2) NOT NULL DEFAULT '0', "unit" character varying, "tax" numeric(14,2) NOT NULL DEFAULT '0', "taxType" character varying NOT NULL DEFAULT 'exclusive', "sortOrder" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_beb45414574cb1de0c433280d31" PRIMARY KEY ("id"))`,
  `CREATE INDEX IF NOT EXISTS "IDX_fdbc4e4b32962f9adf69a46c82" ON "sale_draft_lines" ("tenantId")`,
  `CREATE INDEX IF NOT EXISTS "IDX_ba8c316b4ae8a4c4b9ff0e6d41" ON "sale_draft_lines" ("documentId")`,
  `CREATE INDEX IF NOT EXISTS "IDX_e6cf1fd4773b4d9c00c48a0b5e" ON "sale_draft_lines" ("productId")`,
  `CREATE TABLE IF NOT EXISTS "sale_drafts" ("id" character varying NOT NULL, "tenantId" character varying, "reference" character varying NOT NULL, "partyId" character varying NOT NULL, "warehouseId" character varying NOT NULL, "discount" numeric(14,2) NOT NULL, "paymentStatus" character varying NOT NULL, "paymentMethod" character varying, "bankId" character varying, "paidAmount" numeric(14,2) NOT NULL, "fulfillmentStatus" character varying NOT NULL DEFAULT 'delivered', "notes" text, "date" character varying, "status" character varying NOT NULL DEFAULT 'pending', "saleId" character varying, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "createdById" character varying, "approvedById" character varying, "approvedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_9ee1ec634a2627eaaedb4d44024" PRIMARY KEY ("id"))`,
  `CREATE INDEX IF NOT EXISTS "IDX_80072330b922578a2d37973b19" ON "sale_drafts" ("tenantId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_a0c1dc69913d9a5d32c425bcc9" ON "sale_drafts" ("tenantId", "reference")`,
];

/** Sale drafts had routes but no tables, so every one of those routes failed. */
export class SaleDrafts1782259380000 implements MigrationInterface {
  name = 'SaleDrafts1782259380000';

  async up(runner: QueryRunner) {
    for (const statement of STATEMENTS) await runner.query(statement);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE "sale_draft_lines"');
    await runner.query('DROP TABLE "sale_drafts"');
  }
}
