#!/bin/sh
# Restores a backup set created by backup.sh.
#   docker compose run --rm backup restore.sh 2026-10-01T0300Z            # all databases
#   docker compose run --rm backup restore.sh 2026-10-01T0300Z ccs_hiring # one database
# DESTRUCTIVE: existing objects in the target database are dropped and recreated.
# Stop the application services first:  docker compose stop gateway auth account hiring payment media media-worker
set -eu

STAMP="${1:?usage: restore.sh <timestamp> [database]}"
ONLY="${2:-}"
: "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET is required}"
export PGHOST="${PGHOST:-postgres}" PGUSER="${PGUSER:-ccs}"
PREFIX="${BACKUP_PREFIX:-postgres}"
dir="/tmp/restore-$STAMP"
mkdir -p "$dir"

aws s3 cp --recursive --only-show-errors "s3://$BACKUP_S3_BUCKET/$PREFIX/$STAMP/" "$dir"
for file in "$dir"/*.dump; do
  db="$(basename "$file" .dump)"
  if [ -n "$ONLY" ] && [ "$ONLY" != "$db" ]; then continue; fi
  echo "[restore] $db"
  pg_restore --clean --if-exists --no-owner -d "$db" "$file"
done
rm -rf "$dir"
echo "[restore] complete — restart the services: docker compose up -d"
