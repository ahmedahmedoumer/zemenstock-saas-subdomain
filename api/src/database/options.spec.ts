import { describe, expect, it } from 'vitest';
import { databaseOptions, schemaSyncEnabled } from './options.js';

const read = (values: Record<string, string>) => (key: string) => values[key];

describe('schema changes', () => {
  it('never lets TypeORM alter a production schema by itself', () => {
    expect(schemaSyncEnabled(read({ NODE_ENV: 'production', TYPEORM_SYNC: 'true' }))).toBe(false);
  });

  it('is off unless a developer asks for it', () => {
    expect(schemaSyncEnabled(read({}))).toBe(false);
    expect(schemaSyncEnabled(read({ TYPEORM_SYNC: 'true' }))).toBe(true);
  });

  it('runs migrations in order', () => {
    const stamps = databaseOptions(read({})).migrations.map((migration) => Number(/\d{13}$/.exec(migration.name)?.[0]));
    expect(stamps).toEqual([...stamps].sort((left, right) => left - right));
    expect(new Set(stamps).size).toBe(stamps.length);
  });
});
