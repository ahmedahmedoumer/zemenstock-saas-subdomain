"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// Read once before the page starts, because the page reads its login without waiting.
const start = ipcRenderer.sendSync("start");
const values = new Map(Object.entries(start.values));

contextBridge.exposeInMainWorld("zemenDesktop", {
  version: start.version,
  apiUrl: start.apiUrl,
  authUrl: start.authUrl,
  store: {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, String(value));
      ipcRenderer.send("store:set", key, String(value));
    },
    removeItem: (key) => {
      values.delete(key);
      ipcRenderer.send("store:remove", key);
    },
  },
  sql: (name, action, sql, params) => ipcRenderer.invoke("sql", name, action, sql, params),
  saveFile: (name, content) => ipcRenderer.invoke("save:file", name, content),
  savePdf: (name, html) => ipcRenderer.invoke("save:pdf", name, html),
  update: {
    status: () => ipcRenderer.invoke("update:status"),
    check: () => ipcRenderer.invoke("update:check"),
    install: () => ipcRenderer.invoke("update:install"),
    onStatus: (listener) => {
      const handler = (_event, status) => listener(status);
      ipcRenderer.on("update:status", handler);
      return () => ipcRenderer.removeListener("update:status", handler);
    },
  },
});
