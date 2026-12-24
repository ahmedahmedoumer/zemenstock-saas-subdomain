"use strict";

const { app, BrowserWindow, shell, session } = require("electron");
const path = require("node:path");

// An installed app has no ZEMENSTOCK_URL, so a build for another address saves it in package.json.
const { zemenstockUrl } = require("./package.json");
const APP_URL = (process.env.ZEMENSTOCK_URL || zemenstockUrl || "https://zemenstocks.com").replace(/\/$/, "");
const ALLOWED_HOSTS = new Set(
  [new URL(APP_URL).hostname, "localhost", "127.0.0.1"]
    .concat((process.env.ZEMENSTOCK_ALLOWED_HOSTS || "").split(",").map((value) => value.trim()).filter(Boolean))
    .map((value) => value.toLowerCase()),
);

function isAllowed(target) {
  try {
    const url = new URL(target);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    if (ALLOWED_HOSTS.has(host)) return true;
    return [...ALLOWED_HOSTS].some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: "#0f1218",
    title: "Zemen Stock",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "assets", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowed(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!isAllowed(url)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  void win.loadURL(APP_URL, {
    extraHeaders: "Cache-Control: max-age=60\n",
  });
}

app.whenReady().then(() => {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [
          "default-src 'self' https: http: data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: http:; style-src 'self' 'unsafe-inline' https: http:; img-src 'self' data: blob: https: http:; connect-src 'self' https: http: ws: wss:;",
        ],
      },
    });
  });

  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("web-contents-created", (_event, contents) => {
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
});
