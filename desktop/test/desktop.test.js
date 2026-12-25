"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { afterEach, beforeEach, describe, it } = require("node:test");
const { readAddresses } = require("../src/config");
const { Databases } = require("../src/database");
const { createServer } = require("../src/server");
const { storeSettings } = require("../store/settings");
const { createUpdates } = require("../src/updates");
const { Vault } = require("../src/vault");

let folder;
beforeEach(() => (folder = fs.mkdtempSync(path.join(os.tmpdir(), "desktop-"))));
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

const flip = (data) => Buffer.from(data.map((byte) => byte ^ 0x5a));
const cipher = { encrypt: (text) => flip(Buffer.from(text)), decrypt: (data) => flip(data).toString() };

describe("the vault", () => {
  it("keeps values for the next start, and never as readable text", () => {
    const file = path.join(folder, "vault.json");
    const vault = new Vault(file, cipher);
    vault.set("page:token", "secret-login");
    const key = vault.databaseKey();
    const again = new Vault(file, cipher);
    assert.equal(again.get("page:token"), "secret-login");
    assert.deepEqual(again.databaseKey(), key);
    assert.equal(fs.readFileSync(file, "utf8").includes("secret-login"), false);
  });

  it("does not show the page the database key", () => {
    const vault = new Vault(path.join(folder, "vault.json"), cipher);
    vault.databaseKey();
    vault.set("page:language", "am");
    assert.deepEqual(vault.pageValues(), { language: "am" });
  });

  it("starts empty when the file is damaged", () => {
    const file = path.join(folder, "vault.json");
    fs.writeFileSync(file, "{half");
    assert.equal(new Vault(file, cipher).get("page:token"), null);
  });
});

describe("the databases", () => {
  const name = "zemenstock-abebe.db";
  let databases;
  beforeEach(() => {
    databases = new Databases(folder, Buffer.alloc(32, 7));
    databases.handle(name, "open");
  });
  afterEach(() => databases.closeAll());

  it("keeps each stock in its own encrypted file", () => {
    databases.handle(name, "exec", "CREATE TABLE items (name TEXT)");
    databases.handle(name, "run", "INSERT INTO items VALUES (?)", ["Secret soap"]);
    databases.handle("zemenstock-other.db", "open");
    assert.throws(() => databases.handle("zemenstock-other.db", "all", "SELECT * FROM items"), /no such table/);
    databases.closeAll();
    const bytes = fs.readFileSync(path.join(folder, name));
    assert.equal(bytes.includes("Secret soap"), false);
    assert.equal(bytes.includes("SQLite format"), false);
    databases.handle(name, "open");
    assert.deepEqual(databases.handle(name, "get", "SELECT name FROM items"), { name: "Secret soap" });
  });

  it("understands numbered parameters", () => {
    assert.deepEqual(databases.handle(name, "get", "SELECT ?2 AS b, ?1 AS a, ?2 AS c", ["x", "y"]), { b: "y", a: "x", c: "y" });
  });

  it("opens no other file", () => {
    for (const bad of ["../vault.json", "zemenstock-../x.db", "C:\\x.db", "zemenstock-A.db", "", null]) {
      assert.throws(() => databases.handle(bad, "open"), /cannot be opened/);
    }
    assert.throws(() => databases.handle(name, "constructor"), /cannot be opened/);
  });

  it("does not bring a deleted file back for a late query", () => {
    databases.handle(name, "exec", "CREATE TABLE items (name TEXT)");
    databases.handle(name, "delete");
    assert.throws(() => databases.handle(name, "all", "SELECT * FROM items"), /not open/);
    assert.deepEqual(fs.readdirSync(folder), []);
  });

  it("undoes a change that a reloaded page left half done", () => {
    databases.handle(name, "exec", "CREATE TABLE items (name TEXT)");
    databases.handle(name, "exec", "BEGIN IMMEDIATE");
    databases.handle(name, "run", "INSERT INTO items VALUES ('half')");
    databases.handle(name, "open");
    assert.deepEqual(databases.handle(name, "all", "SELECT * FROM items"), []);
  });

  it("puts a file aside that this Windows account cannot unlock", () => {
    databases.handle(name, "exec", "CREATE TABLE items (name TEXT)");
    databases.closeAll();
    const other = new Databases(folder, Buffer.alloc(32, 9));
    other.handle(name, "open");
    assert.deepEqual(other.handle(name, "all", "SELECT name FROM sqlite_master"), []);
    other.closeAll();
    assert.equal(fs.readdirSync(folder).some((file) => file.startsWith(`${name}.locked-`)), true);
  });
});

describe("the page's server", () => {
  let sent;
  let answer;
  const make = () =>
    createServer({
      folder,
      apiUrl: "https://api.shop.test",
      authUrl: "https://shop.test",
      token: () => "saved-token",
      send: async (url, init) => {
        sent = { url, init };
        return answer();
      },
    });
  beforeEach(() => {
    answer = () => new Response("{}", { headers: { "set-cookie": "a=b", "set-auth-token": "new" } });
    fs.writeFileSync(path.join(folder, "index.html"), "<p>app</p>");
    fs.writeFileSync(path.join(folder, "app.js"), "1");
    fs.writeFileSync(path.join(folder, "..", "outside.js"), "secret");
  });
  afterEach(() => fs.rmSync(path.join(folder, "..", "outside.js"), { force: true }));

  it("gives the page its files, one HTML file for every address, and nothing outside the folder", async () => {
    const handle = make();
    assert.equal(await (await handle(new Request("https://app/app.js"))).text(), "1");
    const page = await handle(new Request("https://app/sales/new"));
    assert.equal(await page.text(), "<p>app</p>");
    assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
    assert.equal((await handle(new Request("https://app/missing.js"))).status, 404);
    assert.equal((await handle(new Request("https://app/..%2foutside.js"))).status, 404);
  });

  it("sends API calls on with their own headers and without the page's address or cookies", async () => {
    await make()(new Request("https://app/__api/sync/push?x=1", { method: "POST", body: "[]", headers: { origin: "zemen://app", "x-tenant-slug": "abebe" } }));
    assert.equal(sent.url, "https://api.shop.test/sync/push?x=1");
    assert.equal(sent.init.headers.get("origin"), null);
    assert.equal(sent.init.headers.get("x-tenant-slug"), "abebe");
    assert.equal(sent.init.headers.get("authorization"), null);
    assert.equal(Buffer.from(sent.init.body).toString(), "[]");
  });

  it("adds the login to sign-in calls and hides the cookies of the answer", async () => {
    const reply = await make()(new Request("https://app/__auth/api/auth/get-session"));
    assert.equal(sent.init.headers.get("authorization"), "Bearer saved-token");
    assert.equal(sent.init.headers.get("expo-origin"), "zemenstock://");
    assert.equal(reply.headers.get("set-cookie"), null);
    assert.equal(reply.headers.get("set-auth-token"), "new");
  });

  it("tells the page that the connection failed, so its work stays queued", async () => {
    answer = () => {
      throw new Error("net::ERR_INTERNET_DISCONNECTED");
    };
    assert.equal((await make()(new Request("https://app/__api/health"))).type, "error");
  });
});

describe("addresses", () => {
  it("accepts https, and http only on this computer", () => {
    assert.deepEqual(readAddresses({ apiUrl: "https://a.test/", authUrl: "http://localhost:3000" }), { apiUrl: "https://a.test", authUrl: "http://localhost:3000" });
    assert.throws(() => readAddresses({ apiUrl: "http://a.test", authUrl: "https://b.test" }), /https/);
  });
});

describe("updates", () => {
  function setup(login = "token") {
    const updater = new EventEmitter();
    updater.setFeedURL = (feed) => (updater.feed = feed);
    updater.checks = 0;
    updater.checkForUpdates = async () => void updater.checks++;
    updater.quitAndInstall = () => (updater.installed = true);
    const seen = [];
    const log = { warn() {} };
    return { updater, seen, updates: createUpdates({ updater, feedUrl: "https://shop.test/u", token: () => login, enabled: true, announce: (s) => seen.push(s.state), log }) };
  }

  it("asks only for a signed-in person, with their login", async () => {
    const out = setup(null);
    await out.updates.check();
    assert.equal(out.updater.checks, 0);
    const { updater, updates } = setup();
    await updates.check();
    assert.deepEqual(updater.requestHeaders, { Authorization: "Bearer token" });
    assert.equal(updates.status().state, "idle");
  });

  it("installs only a version that has arrived", async () => {
    const { updater, updates } = setup();
    updates.install();
    assert.equal(updater.installed, undefined);
    updater.emit("update-downloaded", { version: "2.1.0" });
    assert.deepEqual(updates.status(), { state: "ready", version: "2.1.0" });
    updates.install();
    assert.equal(updater.installed, true);
  });

  it("stays quiet when there is no connection", async () => {
    const { updater, updates } = setup();
    updater.checkForUpdates = async () => {
      throw new Error("offline");
    };
    await updates.check();
    assert.equal(updates.status().state, "idle");
  });
});

describe("the Store package", () => {
  const addresses = { apiUrl: "https://api.shop.test", authUrl: "https://shop.test" };
  const identity = { MS_STORE_IDENTITY_NAME: "123Shop.Stock", MS_STORE_PUBLISHER: "CN=ABC", MS_STORE_PUBLISHER_NAME: "Shop" };

  it("carries the identity from Partner Center and a version newer than the last", () => {
    const made = storeSettings({ ...identity, GITHUB_RUN_NUMBER: "57" }, "2.0.0", addresses);
    assert.deepEqual(made, {
      version: "2.0.57",
      addresses,
      appx: { identityName: "123Shop.Stock", publisher: "CN=ABC", publisherDisplayName: "Shop" },
      listed: true,
    });
  });

  it("can be built for testing without one, and never with half of one", () => {
    assert.equal(storeSettings({ MS_STORE_PUBLISHER: "" }, "2.0.0", addresses).listed, false);
    assert.throws(() => storeSettings({ MS_STORE_PUBLISHER: "CN=ABC" }, "2.0.0", addresses), /together/);
    assert.throws(() => storeSettings({ ...identity, MS_STORE_PUBLISHER: "Shop" }, "2.0.0", addresses), /CN=/);
  });
});
