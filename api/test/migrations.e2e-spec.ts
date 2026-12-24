import 'reflect-metadata';
import type { Client } from 'pg';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseOptions } from '../src/database/options.js';
import { temporaryDatabase } from './stock.js';

describe('migrations', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let client: Client;

  function source() {
    return new DataSource({
      ...databaseOptions((key) => (key === 'DB_DATABASE' ? database.name : process.env[key])),
      migrationsRun: false,
    });
  }

  async function pendingChanges(dataSource: DataSource) {
    const log = await dataSource.driver.createSchemaBuilder().log();
    return log.upQueries.map((query) => query.query);
  }

  beforeAll(async () => {
    database = await temporaryDatabase();
    client = await database.connect();
  });

  afterAll(async () => {
    await client.end();
    await database.drop();
  });

  it('build every table the entities describe on an empty database', async () => {
    const dataSource = await source().initialize();
    await dataSource.runMigrations();
    expect(await pendingChanges(dataSource)).toEqual([]);
    await dataSource.destroy();
  });

  it('take over a database the automatic sync built, add what is missing, and keep its records', async () => {
    await client.query('drop table migrations, permission_groups');
    await client.query('alter table people drop column "telegramUsername"');
    await client.query('drop table recipe_lines');
    await client.query(`insert into warehouses (id, name, phone, email, "createdAt") values ('w1', 'Bole', '', '', now())`);
    const dataSource = await source().initialize();
    expect(await dataSource.runMigrations()).toHaveLength(8);
    expect(await pendingChanges(dataSource)).toEqual([]);
    expect((await client.query('select name from warehouses')).rows).toEqual([{ name: 'Bole' }]);
    expect(await dataSource.runMigrations()).toEqual([]);
    await dataSource.destroy();
  });
});
