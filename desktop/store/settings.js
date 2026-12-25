"use strict";

const TEST = { identityName: "ZemenStock.Test", publisher: "CN=ZemenStockTest", publisherDisplayName: "Zemen Stock" };

/**
 * What the package says about itself. The three identity values are in Partner Center under "Product identity", and
 * the Store refuses a package where one of them differs.
 */
function storeSettings(env, version, addresses) {
  const value = (name) => env[name]?.trim() || undefined;
  const identity = {
    identityName: value("MS_STORE_IDENTITY_NAME"),
    publisher: value("MS_STORE_PUBLISHER"),
    publisherDisplayName: value("MS_STORE_PUBLISHER_NAME"),
  };
  const given = Object.values(identity).filter(Boolean).length;
  if (given && given < 3) throw new Error("Set MS_STORE_IDENTITY_NAME, MS_STORE_PUBLISHER and MS_STORE_PUBLISHER_NAME together, as Partner Center shows them.");
  if (given && !identity.publisher.startsWith("CN=")) throw new Error("MS_STORE_PUBLISHER starts with CN=, as Partner Center shows it.");

  // The run number makes every package newer than the last. The Store keeps the fourth number for itself, so it stays 0.
  const [major, minor, patch] = version.split(".");
  const run = value("GITHUB_RUN_NUMBER");
  return {
    version: `${major}.${minor}.${run ?? patch}`,
    addresses: { apiUrl: value("API_URL") ?? addresses.apiUrl, authUrl: value("WEB_URL") ?? addresses.authUrl },
    appx: given ? identity : TEST,
    listed: Boolean(given),
  };
}

module.exports = { storeSettings };
