"use strict";

const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("zemenDesktop", {
  platform: process.platform,
  secure: true,
});
