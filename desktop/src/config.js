"use strict";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The two servers. They are written into package.json when the installer is built. */
function readAddresses(saved, env = {}) {
  const address = (name, value) => {
    const url = new URL(value);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && LOCAL.has(url.hostname))) {
      throw new Error(`${name} must use https`);
    }
    return url.href.replace(/\/$/, "");
  };
  return {
    apiUrl: address("The API address", env.ZEMENSTOCK_API_URL || saved?.apiUrl || "https://api.zemenstocks.com"),
    authUrl: address("The stock address", env.ZEMENSTOCK_URL || saved?.authUrl || "https://zemenstocks.com"),
  };
}

module.exports = { readAddresses };
