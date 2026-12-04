#!/usr/bin/env bash
# Nightly PostgreSQL backup. Install with cron (as the deploy user):
#   15 3 * * * /srv/thawline/infra/scripts/backup.sh >> /var/log/thawline-backup.log 2>&1
# Reads DATABASE_URL, BACKUP_DIR, BACKUP_KEEP_DAYS, BACKUP_REMOTE from /srv/thawline/.env.
# BACKUP_REMOTE (optional) is an rclone remote path (e.g. "b2:thawline-backups") for off-box copies;
# copies older than BACKUP_KEEP_DAYS are deleted there too. Use an rclone "crypt" remote to encrypt them.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
if [[ -f "$ROOT/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env"
  set +a
fi

: "${DATABASE_URL:?DATABASE_URL is not set}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/thawline}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DB_URL="${DATABASE_URL%%\?*}"   # pg_dump does not understand Prisma's ?schema= parameter

mkdir -p "$BACKUP_DIR"
OUT="$BACKUP_DIR/thawline-$STAMP.dump"

echo "[$(date -u +%FT%TZ)] dumping to $OUT"
pg_dump --format=custom --no-owner --no-privileges --dbname="$DB_URL" --file="$OUT"
sha256sum "$OUT" > "$OUT.sha256"

if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  echo "uploading to $BACKUP_REMOTE"
  rclone copy "$OUT" "$BACKUP_REMOTE/" && rclone copy "$OUT.sha256" "$BACKUP_REMOTE/"
fi

find "$BACKUP_DIR" -name 'thawline-*.dump*' -mtime +"$BACKUP_KEEP_DAYS" -delete
# The privacy policy promises deleted accounts leave the backups within BACKUP_KEEP_DAYS: prune off-box too.
if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  rclone delete --min-age "${BACKUP_KEEP_DAYS}d" --include 'thawline-*.dump*' "$BACKUP_REMOTE/"
fi
echo "done"
# Restore: pg_restore --clean --if-exists --no-owner --dbname="$DB_URL" thawline-<stamp>.dump
