"use strict";

const fs = require("node:fs");
const path = require("node:path");
const Sqlite = require("better-sqlite3-multiple-ciphers");

/** One file per stock, named by the page from the stock's address. Nothing else can be opened. */
const FILE_NAME = /^zemenstock-[a-z0-9][a-z0-9-]{0,62}\.db$/;
const ACTIONS = new Set(["open", "exec", "run", "get", "all", "close", "delete"]);
const STATEMENTS = 400;

/** The stocks' records on this computer, in encrypted SQLite files. */
class Databases {
  constructor(folder, key) {
    this.folder = folder;
    this.key = key;
    this.open = new Map();
  }

  handle(name, action, sql, params) {
    if (typeof name !== "string" || !FILE_NAME.test(name) || !ACTIONS.has(action)) throw new Error("That database cannot be opened");
    if (action === "open") return void this.connect(name);
    if (action === "close") return this.close(name);
    if (action === "delete") return this.remove(name);
    // A late query after sign-out must not bring the deleted file back.
    const entry = this.open.get(name);
    if (!entry) throw new Error("That database is not open");
    const { db, statements } = entry;
    if (action === "exec") return void db.exec(sql);
    let statement = statements.get(sql);
    if (!statement) {
      const plain = numbered(sql);
      statement = { prepared: db.prepare(plain.sql), order: plain.order };
      if (statements.size >= STATEMENTS) statements.clear();
      statements.set(sql, statement);
    }
    const values = statement.order ? statement.order.map((index) => params[index]) : (params ?? []);
    if (action === "run") return { changes: statement.prepared.run(...values).changes };
    if (action === "get") return statement.prepared.get(...values) ?? null;
    return statement.prepared.all(...values);
  }

  connect(name) {
    const known = this.open.get(name);
    if (known) {
      // The page was loaded again in the middle of a change. What it had not finished is undone.
      if (known.db.inTransaction) known.db.exec("ROLLBACK");
      return known;
    }
    fs.mkdirSync(this.folder, { recursive: true });
    const file = path.join(this.folder, name);
    let db;
    try {
      db = this.unlock(file);
    } catch (error) {
      if (!/not a database/i.test(error.message)) throw error;
      // The key is gone with the Windows account that made it. The file is put aside, not deleted, and the
      // stock is read from the server again.
      for (const suffix of ["", "-wal", "-shm"]) {
        if (fs.existsSync(file + suffix)) fs.renameSync(file + suffix, `${file}.locked-${Date.now()}${suffix}`);
      }
      db = this.unlock(file);
    }
    const entry = { db, statements: new Map() };
    this.open.set(name, entry);
    return entry;
  }

  unlock(file) {
    const db = new Sqlite(file, { timeout: 5000 });
    try {
      db.pragma("cipher='chacha20'");
      db.key(this.key);
      db.prepare("SELECT COUNT(*) FROM sqlite_master").get();
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  }

  close(name) {
    this.open.get(name)?.db.close();
    this.open.delete(name);
  }

  remove(name) {
    this.close(name);
    for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(path.join(this.folder, name) + suffix, { force: true });
  }

  closeAll() {
    for (const name of [...this.open.keys()]) this.close(name);
  }
}

/** The driver has no numbered parameters, so "?2 … ?1 … ?2" becomes three plain ones in that order. */
function numbered(sql) {
  if (!/\?\d/.test(sql)) return { sql, order: null };
  const order = [];
  return { sql: sql.replace(/\?(\d+)/g, (_, index) => (order.push(Number(index) - 1), "?")), order };
}

module.exports = { Databases, FILE_NAME };
