"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

/**
 * Small secrets on disk: the login, the page's choices, and the key of the database. Each value is
 * encrypted by Windows for the signed-in Windows account, so a copy of the file opens nowhere else.
 */
class Vault {
  constructor(file, cipher) {
    this.file = file;
    this.cipher = cipher;
    this.values = new Map();
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      for (const [key, value] of Object.entries(saved)) {
        try {
          this.values.set(key, cipher.decrypt(Buffer.from(value, "base64")));
        } catch {
          // Written by another Windows account, or before its password was reset. It is as good as missing.
        }
      }
    } catch {
      // The first start has no file.
    }
  }

  get(key) {
    return this.values.get(key) ?? null;
  }

  set(key, value) {
    if (this.values.get(key) === value) return;
    this.values.set(key, value);
    this.save();
  }

  remove(key) {
    if (this.values.delete(key)) this.save();
  }

  /** What the page may read. The database key never leaves this process. */
  pageValues() {
    return Object.fromEntries([...this.values].filter(([key]) => key.startsWith("page:")).map(([key, value]) => [key.slice(5), value]));
  }

  databaseKey() {
    const saved = this.get("database-key");
    if (saved) return Buffer.from(saved, "hex");
    const key = crypto.randomBytes(32);
    this.set("database-key", key.toString("hex"));
    return key;
  }

  save() {
    const out = {};
    for (const [key, value] of this.values) out[key] = this.cipher.encrypt(value).toString("base64");
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    // Renamed into place, so a power cut never leaves half a file.
    const draft = `${this.file}.new`;
    fs.writeFileSync(draft, JSON.stringify(out), { mode: 0o600 });
    fs.renameSync(draft, this.file);
  }
}

module.exports = { Vault };
