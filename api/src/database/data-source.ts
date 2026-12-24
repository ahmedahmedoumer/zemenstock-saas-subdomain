import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { databaseOptions } from './options.js';

/** What the TypeORM command line uses. The app builds its own connection in DatabaseModule. */
if (existsSync('.env')) process.loadEnvFile('.env');

export default new DataSource({
  ...databaseOptions((key) => process.env[key]),
  migrationsRun: false,
  synchronize: false,
});
