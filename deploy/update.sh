#!/usr/bin/env bash
# Pulls master from GitHub into this clone, copies the apps next to it, and releases them.
# `update.sh` takes the newest master, `update.sh <commit>` a commit of master. GitHub Actions runs it after the tests.
set -euo pipefail

# Everything is in a function, because the pull may replace this file while it runs.
main() {
  local clone base commit app
  clone=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
  base=$(dirname "$clone")

  # Node may come from nvm, which a login over ssh does not load.
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck disable=SC1091
  if [ -s "$NVM_DIR/nvm.sh" ]; then . "$NVM_DIR/nvm.sh"; fi

  exec 8>"$clone/update.lock"
  flock -w 1200 8 || { echo "Another update is still running." >&2; exit 1; }

  cd "$clone"
  git fetch --quiet origin master
  commit=$(git rev-parse --verify --quiet "${1:-origin/master}^{commit}") || { echo "Commit $1 is not on master." >&2; exit 1; }
  git merge-base --is-ancestor "$commit" origin/master || { echo "Commit $1 is not on master." >&2; exit 1; }
  # Only files that git knows are replaced. The Windows installer and the previous builds stay.
  git reset --quiet --hard "$commit"
  echo "== Pulled $(git log -1 --format='%h %s')"

  mkdir -p "$base/api/uploads" "$base/stock"
  for app in api stock; do
    rsync -a --delete \
      --exclude /node_modules/ --exclude /dist/ --exclude /.next/ --exclude /uploads/ \
      --exclude '/.env' --exclude '/.env.*' --exclude '*.tsbuildinfo' \
      "$clone/$app/" "$base/$app/"
  done

  API_DIR="$base/api" STOCK_DIR="$base/stock" OPS_DIR="$clone" bash "$clone/deploy/release.sh"
}

main "$@"
exit
