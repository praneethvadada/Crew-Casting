#!/bin/sh
# Dumps every service database (pg_dump custom format) and uploads the set to
#   s3://$BACKUP_S3_BUCKET/$BACKUP_PREFIX/<UTC timestamp>/<db>.dump
# Runs once a day at BACKUP_HOUR_UTC (default 03). `backup.sh once` runs immediately.
# Retention is handled by an S3 lifecycle rule on the bucket (see docs/11-deployment.md).
set -eu

: "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET is required}"
: "${PGPASSWORD:?PGPASSWORD is required}"
PGHOST="${PGHOST:-postgres}"
PGUSER="${PGUSER:-ccs}"
PREFIX="${BACKUP_PREFIX:-postgres}"
HOUR="$(printf '%02d' "${BACKUP_HOUR_UTC:-3}")"
DATABASES="ccs_auth ccs_account ccs_hiring ccs_payment ccs_media"
# Server-side encryption for the uploaded dumps (AES256 by default; empty disables, e.g. for S3-compatible test stores).
SSE="${BACKUP_SSE-AES256}"
export PGHOST PGUSER

# Data residency: database backups contain personal information and must stay
# in Canada. With real AWS S3, the bucket's actual region is checked before
# every upload. A custom endpoint (S3-compatible test store) is refused in production.
check_canada() {
  if [ -n "${AWS_ENDPOINT_URL:-}" ]; then
    if [ "${APP_ENV:-}" = "production" ]; then echo "[backup] REFUSING: custom S3 endpoint not allowed in production" >&2; return 1; fi
    return 0
  fi
  loc="$(aws s3api get-bucket-location --bucket "$BACKUP_S3_BUCKET" --query LocationConstraint --output text 2>/dev/null || echo unknown)"
  case "$loc" in
    ca-central-1|ca-west-1) return 0 ;;
    *) echo "[backup] REFUSING: backup bucket '$BACKUP_S3_BUCKET' is in '$loc' — backups must be stored in Canada (ca-central-1 or ca-west-1)" >&2; return 1 ;;
  esac
}

run_backup() {
  check_canada || return 1
  stamp="$(date -u +%Y-%m-%dT%H%MZ)"
  dir="/tmp/backup-$stamp"
  mkdir -p "$dir"
  for db in $DATABASES; do
    echo "[backup] dumping $db"
    pg_dump -Fc --no-owner "$db" > "$dir/$db.dump"
  done
  echo "[backup] uploading to s3://$BACKUP_S3_BUCKET/$PREFIX/$stamp/"
  # shellcheck disable=SC2086
  aws s3 cp --recursive --only-show-errors ${SSE:+--sse "$SSE"} "$dir" "s3://$BACKUP_S3_BUCKET/$PREFIX/$stamp/"
  rm -rf "$dir"
  echo "[backup] done $stamp"
}

if [ "${1:-}" = "once" ]; then
  run_backup
  exit 0
fi

echo "[backup] scheduler started — daily at ${HOUR}:00 UTC"
last=""
while true; do
  today="$(date -u +%F)"
  if [ "$(date -u +%H)" = "$HOUR" ] && [ "$last" != "$today" ]; then
    if run_backup; then last="$today"; else echo "[backup] FAILED — will retry in 5 minutes" >&2; fi
  fi
  sleep 300
done
