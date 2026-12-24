import { rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

/** Stands in for expo-sqlite with the SQLite that comes with Node, so tests run the app's real SQL. */
export function sqliteIn(folder: string) {
  const file = (name: string) => path.join(folder, name);
  return {
    openDatabaseAsync: async (name: string) => new Database(new DatabaseSync(file(name))),
    deleteDatabaseAsync: async (name: string) => {
      for (const suffix of ["", "-wal", "-shm"]) rmSync(file(name) + suffix, { force: true });
    },
  };
}

class Database {
  constructor(private readonly db: DatabaseSync) {}

  async execAsync(sql: string) {
    this.db.exec(sql);
  }

  async runAsync(sql: string, params: SQLInputValue[] = []) {
    return this.db.prepare(sql).run(...params);
  }

  async getFirstAsync(sql: string, params: SQLInputValue[] = []) {
    return this.db.prepare(sql).get(...params) ?? null;
  }

  async getAllAsync(sql: string, params: SQLInputValue[] = []) {
    return this.db.prepare(sql).all(...params);
  }

  async withTransactionAsync(work: () => Promise<void>) {
    this.db.exec("BEGIN");
    try {
      await work();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async closeAsync() {
    this.db.close();
  }
}
