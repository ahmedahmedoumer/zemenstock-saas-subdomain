// Starts the installed program on Windows and checks what only a real installation can show: the page opens,
// Windows protects the login, and the encrypted records are still there after a restart.
// Usage: node test/installed.mjs "<path to Zemen Stock.exe>"
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { _electron } from "playwright-core";

const executablePath = process.argv[2];
const file = "zemenstock-installed-check.db";

async function open() {
  const app = await _electron.launch({ executablePath, timeout: 60_000 });
  const page = await app.firstWindow();
  await page.getByText("Open your stock").waitFor({ timeout: 60_000 });
  const data = path.join(await app.evaluate(({ app }) => app.getPath("userData")), "stock");
  const sql = (...args) => page.evaluate(([name, rest]) => window.zemenDesktop.sql(name, ...rest), [file, args]);
  const version = await page.evaluate(() => window.zemenDesktop.version);
  return { app, page, data, sql, version };
}

const first = await open();
console.log("Opened version", first.version, "with its data in", first.data);
await first.page.screenshot({ path: "release/installed.png" });
assert.equal((await first.sql("open")).ok, true);
assert.equal((await first.sql("exec", "CREATE TABLE sales (name TEXT)")).ok, true);
assert.equal((await first.sql("run", "INSERT INTO sales VALUES (?)", ["Readable text"])).ok, true);
await first.page.evaluate(() => window.zemenDesktop.store.setItem("installed-check", "saved login"));
await first.page.waitForTimeout(500);
await first.app.close();

const vault = fs.readFileSync(path.join(first.data, "vault.json"), "utf8");
for (const value of Object.values(JSON.parse(vault))) {
  assert.equal(Buffer.from(value, "base64").includes("saved login"), false, "the login is readable on disk");
}
const bytes = fs.readFileSync(path.join(first.data, file));
assert.equal(bytes.includes("Readable text") || bytes.includes("SQLite format"), false, "the records are readable on disk");
console.log("Login and records are encrypted on disk");

const second = await open();
assert.equal(await second.page.evaluate(() => window.zemenDesktop.store.getItem("installed-check")), "saved login");
assert.equal((await second.sql("open")).ok, true);
assert.deepEqual((await second.sql("all", "SELECT name FROM sales")).value, [{ name: "Readable text" }]);
await second.page.evaluate(() => window.zemenDesktop.store.removeItem("installed-check"));
await second.sql("delete");
await second.app.close();
console.log("Both are back after a restart");
