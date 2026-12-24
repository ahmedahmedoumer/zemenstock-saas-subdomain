#!/usr/bin/env bash
# Checks /var/www/zemenstocks/api/.env and /var/www/zemenstocks/stock/.env before a release: what each app needs, and the values they must share.
# It only prints the names of settings, never their values.
set -euo pipefail

export API_DIR="${API_DIR:-/var/www/zemenstocks/api}"
export STOCK_DIR="${STOCK_DIR:-/var/www/zemenstocks/stock}"

node - <<'JS'
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { parseEnv } = require("node:util");

const problems = [];

function load(dir) {
  const file = join(dir, ".env");
  if (!existsSync(file)) {
    problems.push(`${file} is missing`);
    return {};
  }
  return parseEnv(readFileSync(file, "utf8"));
}

const apiDir = process.env.API_DIR;
const stockDir = process.env.STOCK_DIR;
const api = load(apiDir);
const stock = load(stockDir);

function need(name, values, file) {
  const value = (values[name] ?? "").trim();
  if (!value) problems.push(`${name} is not set in ${file}`);
  else if (/replace-with|paste-the|yourdomain\.com/.test(value)) problems.push(`${name} in ${file} still has the example value`);
}

const apiFile = join(apiDir, ".env");
const stockFile = join(stockDir, ".env");
if (existsSync(apiFile)) {
  for (const name of [
    "NODE_ENV", "DB_HOST", "DB_USERNAME", "DB_PASSWORD", "DB_DATABASE", "ROOT_DOMAIN", "CORS_ORIGIN",
    "ADMIN_EMAIL", "BETTER_AUTH_SECRET", "INTERNAL_API_TOKEN",
  ]) need(name, api, apiFile);
  if (api.NODE_ENV && api.NODE_ENV !== "production") problems.push(`NODE_ENV must be production in ${apiFile}`);
}
if (existsSync(stockFile)) {
  for (const name of [
    "DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "ADMIN_EMAIL", "ADMIN_PASSWORD", "INTERNAL_API_TOKEN",
    "NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_ROOT_DOMAIN",
  ]) need(name, stock, stockFile);
  for (const name of ["NEXT_PUBLIC_ADMIN_EMAIL", "NEXT_PUBLIC_ADMIN_PASSWORD"]) {
    if (stock[name]) problems.push(`Remove ${name} from ${stockFile}: it would be public`);
  }
}

function same(label, left, right) {
  if (left && right && left.trim().toLowerCase() !== right.trim().toLowerCase()) problems.push(`${label} must be the same for both apps`);
}
same("ROOT_DOMAIN and NEXT_PUBLIC_ROOT_DOMAIN", api.ROOT_DOMAIN, stock.NEXT_PUBLIC_ROOT_DOMAIN);
same("ADMIN_EMAIL", api.ADMIN_EMAIL, stock.ADMIN_EMAIL);
for (const name of ["BETTER_AUTH_SECRET", "INTERNAL_API_TOKEN"]) {
  if (api[name] && stock[name] && api[name].trim() !== stock[name].trim()) problems.push(`${name} must be the same for both apps`);
}

if (stock.DATABASE_URL && api.DB_HOST) {
  try {
    const url = new URL(stock.DATABASE_URL);
    const host = (value) => (value === "localhost" ? "127.0.0.1" : value);
    const matches =
      host(url.hostname) === host(api.DB_HOST) &&
      (url.port || "5432") === (api.DB_PORT || "5432") &&
      decodeURIComponent(url.username) === api.DB_USERNAME &&
      decodeURIComponent(url.password) === api.DB_PASSWORD &&
      decodeURIComponent(url.pathname.slice(1)) === api.DB_DATABASE;
    if (!matches) problems.push("DATABASE_URL must point at the database, user, and password in the DB_* settings of the API");
  } catch {
    problems.push("DATABASE_URL is not a valid address. Encode special characters, for example @ as %40");
  }
}

// Another program on the server may use another port, so the site must not send its requests there.
const API_PORT = "4100";
if (stock.API_URL) {
  try {
    const url = new URL(stock.API_URL);
    if (["127.0.0.1", "localhost"].includes(url.hostname) && url.port !== API_PORT) {
      problems.push(`API_URL in ${stockFile} must be http://127.0.0.1:${API_PORT}, where the API runs`);
    }
  } catch {
    problems.push(`API_URL in ${stockFile} is not a valid address`);
  }
}

for (const name of [".env.local", ".env.production", ".env.development", ".env.production.local"]) {
  if (existsSync(join(stockDir, name))) problems.push(`Delete ${join(stockDir, name)}: the build would read it over ${stockFile}`);
}

if (problems.length) {
  console.error(`Settings need attention:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("Settings look right.");
JS
