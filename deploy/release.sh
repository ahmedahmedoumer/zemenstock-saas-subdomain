#!/usr/bin/env bash
# Builds and restarts the apps on the VPS: `release.sh api`, `release.sh stock`, or both without an argument.
# The previous build goes back in place when the new one does not build or does not answer.
set -euo pipefail

export API_DIR="${API_DIR:-/var/www/zemenstocks/api}"
export STOCK_DIR="${STOCK_DIR:-/var/www/zemenstocks/stock}"
OPS_DIR="${OPS_DIR:-/var/www/zemenstocks/zemenstock}"
API_HEALTH_URL="${API_HEALTH_URL:-http://127.0.0.1:4100/health}"
STOCK_HEALTH_URL="${STOCK_HEALTH_URL:-http://127.0.0.1:3001/}"
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

case "${1:-all}" in
  all) apps=(api stock) ;;
  api | stock) apps=("$1") ;;
  *) echo "Usage: release.sh [api|stock]" >&2; exit 2 ;;
esac

mkdir -p "$OPS_DIR/previous"
exec 9>"$OPS_DIR/release.lock"
flock -n 9 || { echo "Another release is running." >&2; exit 1; }

app="" dir="" output="" url="" changed=""

restart() {
  (cd "$dir" && pm2 startOrRestart ecosystem.config.cjs --update-env)
}

# The site can still answer from memory when its files are gone, so one file of the page has to load as well.
answers() {
  local page file
  page=$(curl -fsS --max-time 5 "$url" 2>/dev/null) || return 1
  [ "$app" = stock ] || return 0
  file=$(grep -oE '/_next/static/[^"\\]+\.(css|js)' <<<"$page" | sed -n 1p) || return 1
  [ -n "$file" ] && curl -fsS -o /dev/null --max-time 5 "${url%/}$file" 2>/dev/null
}

healthy() {
  local try
  for try in $(seq 30); do
    if answers; then return 0; fi
    [ "$try" = 30 ] || sleep 2
  done
  return 1
}

put_back() {
  local code=$?
  trap - EXIT
  if [ "$code" -ne 0 ] && [ -n "$changed" ]; then
    echo "The $app release failed." >&2
    if [ -d "$OPS_DIR/previous/$app" ]; then
      rm -rf "${dir:?}/$output"
      mv "$OPS_DIR/previous/$app" "$dir/$output"
      restart || true
      if healthy; then echo "The previous $app build is running again." >&2
      else echo "The previous $app build is back in place but does not answer. See: pm2 logs" >&2; fi
    else
      echo "There is no previous $app build to go back to." >&2
    fi
  fi
  exit "$code"
}
trap put_back EXIT

backup_database() {
  local target="${BACKUP_DIR:-/var/backups/zemenstock}"
  if ! { mkdir -p "$target" && [ -w "$target" ]; } 2>/dev/null; then
    target="$OPS_DIR/backups"
    echo "Cannot write to the usual backup folder, using $target."
  fi
  BACKUP_DIR="$target" bash "$here/backup.sh" database
}

release() {
  app=$1
  case "$app" in
    api) dir=$API_DIR output=dist url=$API_HEALTH_URL ;;
    stock) dir=$STOCK_DIR output=.next url=$STOCK_HEALTH_URL ;;
  esac
  echo "== Releasing $app"
  if [ "$app" = stock ] && [ ! -d "$API_DIR/dist" ]; then
    echo "Release the API first: it creates the tables the site needs." >&2
    return 1
  fi
  cd "$dir"

  rm -rf "$OPS_DIR/previous/$app"
  if [ -d "$output" ]; then
    # The build cache is large and is not needed to run.
    mkdir -p "$OPS_DIR/previous/$app"
    tar -C "$output" --exclude=./cache -cf - . | tar -C "$OPS_DIR/previous/$app" -xf -
  fi
  changed=yes

  npm ci --include=dev --no-audit --no-fund
  npm run build
  if [ "$app" = api ]; then
    mkdir -p uploads
    backup_database
    npm run migration:run
  fi

  restart
  if ! healthy; then
    echo "$app did not answer at $url." >&2
    pm2 logs "zemen-$app" --nostream --lines 40 >&2 || true
    return 1
  fi
  changed=""
  pm2 save >/dev/null
  echo "== $app is up"
}

bash "$here/check-env.sh"
for name in "${apps[@]}"; do release "$name"; done
