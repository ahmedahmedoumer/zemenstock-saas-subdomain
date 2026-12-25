"use strict";

// Builds the package for the Microsoft Store. It needs Windows. The Store signs it, so no certificate is involved.
const { Arch, Platform, build } = require("electron-builder");
const { version, zemenstock } = require("../package.json");
const { storeSettings } = require("./settings");

const { version: number, addresses, appx, listed } = storeSettings(process.env, version, zemenstock);
if (!listed) console.warn("MS_STORE_IDENTITY_NAME, MS_STORE_PUBLISHER and MS_STORE_PUBLISHER_NAME are not set. This package is for testing, and Partner Center will refuse it.");

build({
  targets: Platform.WINDOWS.createTarget("appx", Arch.x64),
  publish: "never",
  config: { extraMetadata: { version: number, zemenstock: addresses }, appx },
}).then(
  (files) => console.log(files.join("\n")),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
