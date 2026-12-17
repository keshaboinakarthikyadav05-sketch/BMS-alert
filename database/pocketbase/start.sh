#!/bin/sh
set -eu

PB_PORT="${PORT:-8090}"
PB_DATA_DIR="${PB_DATA_DIR:-/pb/pb_data}"
PB_MIGRATIONS_DIR="${PB_MIGRATIONS_DIR:-/pb/pb_migrations}"
PB_HOOKS_DIR="${PB_HOOKS_DIR:-/pb/pb_hooks}"

mkdir -p "$PB_DATA_DIR"

# Apply any pending migrations before serving
/pb/pocketbase migrate up \
  --dir="$PB_DATA_DIR" \
  --migrationsDir="$PB_MIGRATIONS_DIR" \
  --hooksDir="$PB_HOOKS_DIR"

# Optional one-time / idempotent superuser bootstrap from environment variables.
# Credentials are never echoed or logged.
if [ -n "${POCKETBASE_SUPERUSER_EMAIL:-}" ] && [ -n "${POCKETBASE_SUPERUSER_PASSWORD:-}" ]; then
  /pb/pocketbase superuser upsert \
    "$POCKETBASE_SUPERUSER_EMAIL" \
    "$POCKETBASE_SUPERUSER_PASSWORD" \
    --dir="$PB_DATA_DIR" \
    --migrationsDir="$PB_MIGRATIONS_DIR" \
    --hooksDir="$PB_HOOKS_DIR" >/dev/null
fi

exec /pb/pocketbase serve \
  --http="0.0.0.0:${PB_PORT}" \
  --dir="$PB_DATA_DIR" \
  --migrationsDir="$PB_MIGRATIONS_DIR" \
  --hooksDir="$PB_HOOKS_DIR"
