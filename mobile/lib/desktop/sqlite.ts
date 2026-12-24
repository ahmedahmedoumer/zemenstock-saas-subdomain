import { desktop, type SqlReply } from "@/lib/desktop/bridge";

/**
 * Stands in for expo-sqlite in the Windows app. The file is on the computer's disk and the app's own
 * process holds it, so the records stay when the window is closed or the page is loaded again.
 */
export type SQLiteDatabase = Database;

async function send(name: string, action: Parameters<NonNullable<ReturnType<typeof desktop>>["sql"]>[1], sql?: string, params?: unknown[]) {
  const bridge = desktop();
  if (!bridge) throw new Error("This build only runs inside the Windows app.");
  const reply: SqlReply = await bridge.sql(name, action, sql, params);
  if (!reply.ok) throw new Error(reply.message);
  return reply.value;
}

export async function openDatabaseAsync(name: string) {
  await send(name, "open");
  return new Database(name);
}

export async function deleteDatabaseAsync(name: string) {
  await send(name, "delete");
}

class Database {
  constructor(private readonly name: string) {}

  async execAsync(sql: string) {
    await send(this.name, "exec", sql);
  }

  async runAsync(sql: string, params: unknown[] = []) {
    return (await send(this.name, "run", sql, params)) as { changes: number };
  }

  async getFirstAsync<T>(sql: string, params: unknown[] = []) {
    return (await send(this.name, "get", sql, params)) as T | null;
  }

  async getAllAsync<T>(sql: string, params: unknown[] = []) {
    return (await send(this.name, "all", sql, params)) as T[];
  }

  async withTransactionAsync(work: () => Promise<void>) {
    await this.execAsync("BEGIN IMMEDIATE");
    try {
      await work();
      await this.execAsync("COMMIT");
    } catch (error) {
      await this.execAsync("ROLLBACK").catch(() => undefined);
      throw error;
    }
  }

  async closeAsync() {
    await send(this.name, "close");
  }
}
