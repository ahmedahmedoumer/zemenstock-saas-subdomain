import { Logger } from '@nestjs/common';
import type { DataSourceOptions } from 'typeorm';
import { SyncChangeSubscriber } from '../sync/sync.subscriber.js';
import { TenantSubscriber } from '../tenancy/subscriber.js';
import { entities } from './entities.js';
import { migrations } from './migrations/index.js';

type Read = (key: string) => string | undefined;

/** Lets TypeORM alter tables to match the entities. For throwaway local databases only. */
export function schemaSyncEnabled(read: Read) {
  if (read('TYPEORM_SYNC')?.trim().toLowerCase() !== 'true') return false;
  if (read('NODE_ENV') !== 'production') return true;
  new Logger('Database').warn('TYPEORM_SYNC=true is ignored in production. Migrations change the schema now, so remove it from .env.');
  return false;
}

export function databaseOptions(read: Read) {
  const local = (value: string) => (read('NODE_ENV') === 'production' ? undefined : value);
  return {
    type: 'postgres',
    host: read('DB_HOST') ?? local('localhost'),
    port: Number(read('DB_PORT') ?? 5432),
    username: read('DB_USERNAME') ?? local('myuser'),
    password: read('DB_PASSWORD') ?? local('StrongPassword123'),
    database: read('DB_DATABASE') ?? local('mydb'),
    entities,
    migrations,
    migrationsTableName: 'migrations',
    // The release script runs them before the restart. This covers local development, and is a no-op after a release.
    migrationsRun: true,
    subscribers: [TenantSubscriber, SyncChangeSubscriber],
    synchronize: schemaSyncEnabled(read),
    extra: { max: Number(read('DB_POOL_SIZE') ?? 10) },
  } satisfies DataSourceOptions;
}
