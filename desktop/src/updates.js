"use strict";

const CHECK_EVERY_MS = 4 * 3_600_000;

/**
 * Keeps the installed app current. The server hands new versions only to a signed-in person whose
 * account is on, so nothing is asked before sign-in. A downloaded version is installed when the person
 * restarts, or by itself when they next close the app.
 */
function createUpdates({ updater, feedUrl, token, enabled, announce, log = console }) {
  let status = { state: "idle", version: null };
  let running = null;

  const set = (state, version = status.version) => {
    status = { state, version };
    announce(status);
  };

  if (enabled) {
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.disableDifferentialDownload = true;
    updater.logger = null;
    updater.setFeedURL({ provider: "generic", url: feedUrl });
    updater.on("update-available", (info) => set("downloading", info.version));
    updater.on("update-downloaded", (info) => set("ready", info.version));
  }

  async function check() {
    const login = token();
    if (!enabled || !login || running || status.state === "ready" || status.state === "downloading") return;
    updater.requestHeaders = { Authorization: `Bearer ${login}` };
    set("checking");
    running = updater
      .checkForUpdates()
      .then((result) => result?.downloadPromise)
      // No connection, or no newer version published yet. The next check may find one.
      .catch((error) => log.warn("Update check:", error.message))
      .finally(() => {
        running = null;
        if (status.state !== "ready") set("idle", null);
      });
    await running;
  }

  return {
    status: () => status,
    check,
    install: () => {
      if (status.state === "ready") updater.quitAndInstall(false, true);
    },
    start: () => {
      if (!enabled) return;
      setTimeout(() => void check(), 20_000).unref();
      setInterval(() => void check(), CHECK_EVERY_MS).unref();
    },
  };
}

module.exports = { createUpdates };
