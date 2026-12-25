"use strict";

const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, safeStorage, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { readAddresses } = require("./src/config");
const { Databases } = require("./src/database");
const { createServer } = require("./src/server");
const { createUpdates } = require("./src/updates");
const { Vault } = require("./src/vault");
const { zemenstock } = require("./package.json");

const ORIGIN = "zemen://app";
const SESSION_TOKEN = "page:zemen-session-token";

protocol.registerSchemesAsPrivileged([
  { scheme: "zemen", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);
// The Store gives its copy an identity of its own, which a second one would hide.
if (!process.windowsStore) app.setAppUserModelId("com.zemenstock.desktop");
// Tests keep their files apart. An installed app always uses the Windows account's own folder.
if (!app.isPackaged && process.env.ZEMENSTOCK_DATA) app.setPath("userData", process.env.ZEMENSTOCK_DATA);

let win = null;
let vault = null;
let databases = null;
let updates = null;

/** Two windows would write to the same records, so a second start shows the first one. */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  void app.whenReady().then(start).catch((error) => {
    dialog.showErrorBox("Zemen Stock", error.message);
    app.exit(1);
  });
}

function start() {
  const addresses = readAddresses(zemenstock, app.isPackaged ? {} : process.env);
  const data = path.join(app.getPath("userData"), "stock");
  vault = new Vault(path.join(data, "vault.json"), protection());
  databases = new Databases(data, vault.databaseKey());
  const token = () => vault.get(SESSION_TOKEN);

  protocol.handle(
    "zemen",
    createServer({ folder: path.join(__dirname, "app"), ...addresses, token, send: (url, init) => net.fetch(url, init) }),
  );
  updates = createUpdates({
    updater: app.isPackaged ? require("electron-updater").autoUpdater : null,
    feedUrl: `${addresses.authUrl}/api/desktop/updates`,
    token,
    // The portable copy has no installer that could replace it, and the Store updates its own copy.
    enabled: app.isPackaged && process.platform === "win32" && !process.windowsStore && !process.env.PORTABLE_EXECUTABLE_FILE,
    announce: (status) => win?.webContents.send("update:status", status),
  });

  session.defaultSession.setPermissionRequestHandler((contents, permission, allow) => {
    // The camera reads barcodes. Nothing else is asked for.
    allow(contents === win?.webContents && (permission === "media" || permission === "clipboard-sanitized-write"));
  });
  answerPage(addresses);
  if (app.isPackaged) Menu.setApplicationMenu(null);
  openWindow();
  updates.start();
}

/** Windows ties the encryption to the signed-in Windows account. */
function protection() {
  if (safeStorage.isEncryptionAvailable()) {
    return { encrypt: (text) => safeStorage.encryptString(text), decrypt: (data) => safeStorage.decryptString(data) };
  }
  if (app.isPackaged) throw new Error("Windows could not protect the saved login on this account. Sign in to Windows again, then start the app.");
  console.warn("No encryption on this computer. The login is kept as plain text, which only a development run allows.");
  return { encrypt: (text) => Buffer.from(text, "utf8"), decrypt: (data) => data.toString("utf8") };
}

/** Everything the page can ask for. A page from anywhere else gets no answer. */
function answerPage(addresses) {
  const ours = (event) => event.senderFrame?.url.startsWith(`${ORIGIN}/`) && event.senderFrame === win?.webContents.mainFrame;
  const handle = (channel, work) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!ours(event)) throw new Error("Not allowed");
      return work(...args);
    });

  ipcMain.on("start", (event) => {
    event.returnValue = ours(event) ? { version: app.getVersion(), ...addresses, values: vault.pageValues() } : { values: {} };
  });
  ipcMain.on("store:set", (event, key, value) => {
    if (ours(event) && typeof key === "string" && typeof value === "string") vault.set(`page:${key}`, value);
  });
  ipcMain.on("store:remove", (event, key) => {
    if (ours(event) && typeof key === "string") vault.remove(`page:${key}`);
  });
  handle("sql", (name, action, sql, params) => {
    try {
      return { ok: true, value: databases.handle(name, action, sql, params) };
    } catch (error) {
      return { ok: false, message: error.message };
    }
  });
  handle("save:file", async (name, content) => {
    const target = await askWhere(name);
    if (target) await fs.promises.writeFile(target, content);
    return Boolean(target);
  });
  handle("save:pdf", async (name, html) => {
    const target = await askWhere(name);
    if (target) await fs.promises.writeFile(target, await printPdf(String(html)));
    return Boolean(target);
  });
  handle("update:status", () => updates.status());
  handle("update:check", () => updates.check());
  handle("update:install", () => updates.install());
}

async function askWhere(name) {
  const clean = path.basename(String(name)).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-") || "file";
  const extension = path.extname(clean).slice(1);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath("downloads"), clean),
    filters: extension ? [{ name: extension.toUpperCase(), extensions: [extension] }] : [],
  });
  return canceled ? null : filePath;
}

/** Windows draws the page, so Amharic comes out right. The hidden window runs no scripts. */
async function printPdf(html) {
  const file = path.join(app.getPath("temp"), `zemenstock-${process.pid}-${Date.now()}.html`);
  await fs.promises.writeFile(file, html, { mode: 0o600 });
  const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false } });
  try {
    await page.loadFile(file);
    return await page.webContents.printToPDF({ landscape: true, pageSize: "A4", printBackground: true, preferCSSPageSize: false });
  } finally {
    page.destroy();
    await fs.promises.rm(file, { force: true });
  }
}

function openWindow() {
  const saved = readBounds();
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    ...saved.bounds,
    minWidth: 420,
    minHeight: 560,
    show: false,
    backgroundColor: "#f4f6fb",
    title: "Zemen Stock",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "assets", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      // Unsent sales keep going out while the window is behind another one.
      backgroundThrottling: false,
    },
  });
  if (saved.maximized) win.maximize();
  win.once("ready-to-show", () => win.show());
  win.on("close", () => vault.set("window", JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized() })));
  win.on("closed", () => (win = null));
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    openOutside(url);
  });
  // A crashed page loads again. Its records are safe in this process.
  win.webContents.on("render-process-gone", (_event, details) => {
    if (details.reason !== "clean-exit") win?.webContents.reload();
  });
  void win.loadURL(`${ORIGIN}/`);
}

function readBounds() {
  try {
    const saved = JSON.parse(vault.get("window") ?? "{}");
    const { width, height } = saved.bounds ?? {};
    return width >= 420 && height >= 560 ? { bounds: { width, height }, maximized: saved.maximized === true } : { bounds: {} };
  } catch {
    return { bounds: {} };
  }
}

/** Links leave the app for the person's browser. */
function openOutside(url) {
  if (/^(https?|mailto|tel):/i.test(url)) void shell.openExternal(url);
}

app.on("web-contents-created", (_event, contents) => contents.on("will-attach-webview", (event) => event.preventDefault()));
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => databases?.closeAll());
