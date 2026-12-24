import { drizzle, type ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite";
import * as SQLite from "expo-sqlite";
import * as schema from "@/lib/offline/drizzle-schema";
import { MIGRATION_SQL, SCHEMA_VERSION } from "@/lib/offline/schema";
import { uuidv7 } from "@/lib/offline/ids";

export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

export class OfflineDatabase {
  constructor(
    readonly slug: string,
    readonly sqlite: SQLite.SQLiteDatabase,
    readonly orm: ExpoSQLiteDatabase<typeof schema>,
  ) {}

  async exec(sql: string) {
    await this.sqlite.execAsync(sql);
  }

  async run(sql: string, params: SqlValue[] = []) {
    try {
      return await this.sqlite.runAsync(sql, params);
    } catch (error) {
      throw wrapStorageError(error);
    }
  }

  async get<T extends SqlRow>(sql: string, params: SqlValue[] = []) {
    return (await this.sqlite.getFirstAsync<T>(sql, params)) ?? null;
  }

  async all<T extends SqlRow>(sql: string, params: SqlValue[] = []) {
    return this.sqlite.getAllAsync<T>(sql, params);
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    let result!: T;
    try {
      await this.sqlite.withTransactionAsync(async () => {
        result = await work();
      });
    } catch (error) {
      throw wrapStorageError(error);
    }
    return result;
  }
}

let current: OfflineDatabase | null = null;
let opening: Promise<OfflineDatabase> | null = null;

export function currentDatabase() {
  return current;
}

export async function openTenantDatabase(slug: string) {
  const clean = slug.trim().toLowerCase();
  if (!clean) throw new Error("Enter the stock address.");
  if (current?.slug === clean) return current;
  if (opening) {
    const opened = await opening;
    if (opened.slug === clean) return opened;
  }
  opening = openInternal(clean).finally(() => {
    opening = null;
  });
  return opening;
}

export async function closeTenantDatabase() {
  if (!current) return;
  const closing = current;
  current = null;
  await closing.sqlite.closeAsync();
}

async function openInternal(slug: string) {
  if (current && current.slug !== slug) {
    await current.sqlite.closeAsync();
    current = null;
  }
  const sqlite = await SQLite.openDatabaseAsync(`zemenstock-${slug}.db`);
  await sqlite.execAsync("PRAGMA journal_mode = WAL;");
  await sqlite.execAsync("PRAGMA foreign_keys = ON;");
  await sqlite.execAsync(MIGRATION_SQL);
  const applied = await sqlite.getFirstAsync<{ version: number }>("SELECT MAX(version) as version FROM schema_migrations");
  if (!applied?.version) {
    await sqlite.runAsync("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", [SCHEMA_VERSION, new Date().toISOString()]);
  }
  const orm = drizzle(sqlite, { schema });
  current = new OfflineDatabase(slug, sqlite, orm);
  await ensureDeviceMeta(current);
  return current;
}

async function ensureDeviceMeta(db: OfflineDatabase) {
  const tenantId = db.slug;
  const existing = await db.get<{ device_id: string }>("SELECT device_id FROM sync_metadata WHERE tenant_id = ?", [tenantId]);
  if (existing) return;
  await db.run(
    "INSERT INTO sync_metadata (tenant_id, cursor, last_synced_at, last_push_at, last_error, device_id) VALUES (?, NULL, NULL, NULL, NULL, ?)",
    [tenantId, uuidv7()],
  );
}

function wrapStorageError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/full|disk|quota|no space/i.test(message)) {
    return new Error("This phone is out of storage. Free some space, then try again.");
  }
  return error instanceof Error ? error : new Error(message);
}
