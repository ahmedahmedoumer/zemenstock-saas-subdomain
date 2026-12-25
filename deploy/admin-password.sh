#!/usr/bin/env bash
# Sets a new password for the platform admin, the ADMIN_EMAIL that opens /admin, and signs that account out everywhere.
# ADMIN_PASSWORD in .env is only used once, when the account is made, so changing it there does nothing.
set -euo pipefail

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
# shellcheck disable=SC1091
if [ -s "$NVM_DIR/nvm.sh" ]; then . "$NVM_DIR/nvm.sh"; fi

cd "${STOCK_DIR:-/var/www/zemenstocks/stock}"
[ -f .env ] || { echo "There is no .env in $PWD." >&2; exit 1; }

read -rsp "New password, at least 8 characters: " password; echo
read -rsp "The same password again: " again; echo
[ "$password" = "$again" ] || { echo "The two passwords are different. Nothing was changed." >&2; exit 1; }
[ "${#password}" -ge 8 ] || { echo "Use at least 8 characters. Nothing was changed." >&2; exit 1; }

# Read from standard input, so the password is not in the list of running programs.
script=$(cat <<'NODE'
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const password = readFileSync(0, "utf8");
const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
if (!email || !process.env.DATABASE_URL) throw new Error("ADMIN_EMAIL or DATABASE_URL is not set in .env.");
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const user = (await client.query('select id from "user" where lower(email) = $1', [email])).rows[0];
  if (!user) throw new Error(`There is no account for ${email} yet. Restart the website once, which makes it.`);
  const hash = await hashPassword(password);
  await client.query("begin");
  const changed = await client.query(`update "account" set password = $2, "updatedAt" = now() where "userId" = $1 and "providerId" = 'credential'`, [user.id, hash]);
  if (!changed.rowCount) {
    await client.query(
      `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt") values ($1, $2, 'credential', $2, $3, now(), now())`,
      [randomUUID(), user.id, hash],
    );
  }
  await client.query(`delete from "session" where "userId" = $1`, [user.id]);
  await client.query("commit");
  console.log(`Done. Sign in at /admin with ${email} and the new password.`);
} finally {
  await client.end();
}
NODE
)
printf '%s' "$password" | node --env-file=.env --input-type=module -e "$script"
