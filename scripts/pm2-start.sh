#!/usr/bin/env sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v pm2 >/dev/null 2>&1; then
  echo "PM2 tidak ditemukan. Instal PM2 pada host sebelum menjalankan script ini." >&2
  exit 127
fi

mkdir -p logs
node --version
node --check src/index.js
npm run wa:diagnose
npm run private-runtime:verify
# One forked PM2 instance is required because Ocha's runtime lock is singleton.
pm2 startOrReload ecosystem.config.cjs --only ocha-lidya-bot --update-env
pm2 save
pm2 status
