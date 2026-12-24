#!/usr/bin/env bash
# Installs what the apps need on a new Ubuntu or Debian server. Safe to run again.
set -euo pipefail

NODE_MAJOR=22
owner="${SUDO_USER:-$(id -un)}"
as_root() { if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo "$@"; fi; }

command -v apt-get >/dev/null || { echo "This script needs Ubuntu or Debian." >&2; exit 1; }

as_root apt-get update
as_root apt-get install -y ca-certificates curl gnupg rsync nginx postgresql postgresql-client certbot python3-certbot-nginx

current=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$current" -lt "$NODE_MAJOR" ]; then
  as_root install -d -m 755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | as_root gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  as_root chmod 644 /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_$NODE_MAJOR.x nodistro main" |
    as_root tee /etc/apt/sources.list.d/nodesource.list >/dev/null
  as_root apt-get update
  as_root apt-get install -y nodejs
fi
command -v pm2 >/dev/null || as_root npm install -g pm2

as_root mkdir -p /var/www/zemenstocks/api/uploads /var/www/zemenstocks/stock /var/www/zemenstocks/zemenstock /var/backups/zemenstock
as_root chown "$owner" /var/www/zemenstocks/api /var/www/zemenstocks/api/uploads /var/www/zemenstocks/stock /var/www/zemenstocks/zemenstock /var/backups/zemenstock
as_root chmod 700 /var/backups/zemenstock
as_root systemctl enable --now nginx postgresql

echo "Ready: node $(node -v), $(psql --version), $(nginx -v 2>&1)"
echo "Next: create the database and the .env files as described in DEPLOY.md."
