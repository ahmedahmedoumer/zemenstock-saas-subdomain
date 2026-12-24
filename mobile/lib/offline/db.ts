import * as SQLite from "expo-sqlite";
import { uuidv7 } from "@/lib/offline/ids";
import { MIGRATIONS } from "@/lib/offline/schema";

export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

/**
 * The open stock's database. Every caller shares one connection, so a transaction must keep the
 * others' writes out of it: they wait until it ends. Inside a transaction, use only the database it
 * passes in. A write through the outer one would wait for itself.
 */
export class OfflineDatabase {
  private turn: Promise<unknown> = Promise.resolve();
  private readonly committed = new Set<() => void>();

  constructor(
    readonly slug: string,
    readonly sqlite: SQLite.SQLiteDatabase,
    private readonly inside = false,
  ) {}

  async run(sql: string, params: SqlValue[] = []) {
    if (this.inside) return this.write(sql, params);
    return this.alone(() => this.write(sql, params));
  }

  async get<T extends SqlRow>(sql: string, params: SqlValue[] = []) {
    return (await this.sqlite.getFirstAsync<T>(sql, params)) ?? null;
  }

  async all<T extends SqlRow>(sql: string, params: SqlValue[] = []) {
    return this.sqlite.getAllAsync<T>(sql, params);
  }

  /** Saves everything `work` writes, or nothing when it throws. */
  async transaction<T>(work: (db: OfflineDatabase) => Promise<T>): Promise<T> {
    if (this.inside) return work(this);
    return this.alone(async () => {
      let result!: T;
      const inner = new OfflineDatabase(this.slug, this.sqlite, true);
      try {
        await this.sqlite.withTransactionAsync(async () => {
          result = await work(inner);
        });
      } catch (error) {
        throw wrapStorageError(error);
      }
      for (const listener of inner.committed) listener();
      return result;
    });
  }

  /** Runs once the open transaction is saved, and never if it is undone. */
  afterCommit(listener: () => void) {
    if (this.inside) this.committed.add(listener);
    else listener();
  }

  /** Waits for whatever is being written, so the file can be closed. */
  async settled() {
    await this.turn;
  }

  private alone<T>(work: () => Promise<T>): Promise<T> {
    const next = this.turn.then(work);
    this.turn = next.catch(() => undefined);
    return next;
  }

  private async write(sql: string, params: SqlValue[]) {
    try {
      return await this.sqlite.runAsync(sql, params);
    } catch (error) {
      throw wrapStorageError(error);
    }
  }
}

let current: OfflineDatabase | null = null;
let turn: Promise<unknown> = Promise.resolve();

export function currentDatabase() {
  return current;
}

/** Opening, closing and deleting take turns, so two screens cannot open the same file twice. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = turn.then(work);
  turn = next.catch(() => undefined);
  return next;
}

export async function openTenantDatabase(slug: string) {
  const clean = slug.trim().toLowerCase();
  if (!clean) throw new Error("Enter the stock address.");
  if (current?.slug === clean) return current;
  return inTurn(async () => {
    if (current?.slug === clean) return current;
    await closeCurrent();
    current = await openInternal(clean);
    return current;
  });
}

export function closeTenantDatabase() {
  return inTurn(closeCurrent);
}

/** Removes a stock's records from this phone. */
export function deleteTenantDatabase(slug: string) {
  const clean = slug.trim().toLowerCase();
  return inTurn(async () => {
    if (current?.slug === clean) await closeCurrent();
    await SQLite.deleteDatabaseAsync(fileName(clean)).catch(() => undefined);
  });
}

async function closeCurrent() {
  if (!current) return;
  const closing = current;
  current = null;
  await closing.settled();
  await closing.sqlite.closeAsync();
}

function fileName(slug: string) {
  return `zemenstock-${slug}.db`;
}

async function openInternal(slug: string) {
  const sqlite = await SQLite.openDatabaseAsync(fileName(slug));
  await sqlite.execAsync("PRAGMA journal_mode = WAL;");
  await sqlite.execAsync("PRAGMA synchronous = NORMAL;");
  await migrate(sqlite, slug);
  const db = new OfflineDatabase(slug, sqlite);
  await db.run(
    `INSERT OR IGNORE INTO sync_metadata (tenant_id, cursor, last_synced_at, last_push_at, last_error, device_id)
     VALUES (?, NULL, NULL, NULL, NULL, ?)`,
    [slug, uuidv7()],
  );
  return db;
}

async function migrate(sqlite: SQLite.SQLiteDatabase, slug: string) {
  await sqlite.execAsync("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);");
  const applied = await sqlite.getFirstAsync<{ version: number | null }>("SELECT MAX(version) as version FROM schema_migrations");
  for (const migration of MIGRATIONS) {
    if (migration.version <= (applied?.version ?? 0)) continue;
    await sqlite.withTransactionAsync(async () => {
      await sqlite.execAsync(migration.sql(slug));
      await sqlite.runAsync("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", [migration.version, new Date().toISOString()]);
    });
  }
}

function wrapStorageError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/\b(full|disk|quota)\b|no space/i.test(message)) {
    return new Error("This phone is out of storage. Free some space, then try again.");
  }
  return error instanceof Error ? error : new Error(message);
}
