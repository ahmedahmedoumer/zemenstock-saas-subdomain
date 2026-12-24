#!/usr/bin/env bash
# Backs up the database and uploaded files. Run it nightly from cron, or as `backup.sh database`
# for the database alone, which is what a release does before it changes the schema.
set -euo pipefail
umask 077

API_DIR="${API_DIR:-/var/www/zemenstocks/api}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/zemenstock}"
KEEP_DAYS="${KEEP_DAYS:-14}"
what="${1:-all}"
env_file="$API_DIR/.env"

setting() {
  local value
  value=$(sed -n "s/^[[:space:]]*\(export[[:space:]]\{1,\}\)\{0,1\}$1[[:space:]]*=[[:space:]]*//p" "$env_file" | tail -n 1 | tr -d '\r')
  case "$value" in
    \"*) value=${value#\"}; value=${value%%\"*} ;;
    \'*) value=${value#\'}; value=${value%%\'*} ;;
    *) value=${value%%#*}; value=${value%"${value##*[![:space:]]}"} ;;
  esac
  printf '%s' "$value"
}

[ -r "$env_file" ] || { echo "Cannot read $env_file" >&2; exit 1; }
PGHOST=$(setting DB_HOST)
PGPORT=$(setting DB_PORT)
PGUSER=$(setting DB_USERNAME)
PGPASSWORD=$(setting DB_PASSWORD)
PGDATABASE=$(setting DB_DATABASE)
PGPORT=${PGPORT:-5432}
export PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE

mkdir -p "$BACKUP_DIR"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
database="$BACKUP_DIR/database-$stamp.dump"
uploads="$BACKUP_DIR/uploads-$stamp.tar.gz"
trap 'rm -f "$database.part" "$uploads.part"' EXIT

# A half-written file never gets the final name, so everything with that name can be restored.
pg_dump --format=custom --no-owner --file="$database.part"
mv "$database.part" "$database"
echo "Saved $database"

if [ "$what" = "all" ] && [ -d "$API_DIR/uploads" ]; then
  tar -czf "$uploads.part" -C "$API_DIR" uploads
  mv "$uploads.part" "$uploads"
  echo "Saved $uploads"
fi

# Only reached after today's backup worked, so a broken backup never removes the older ones.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'database-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime "+$KEEP_DAYS" -delete
