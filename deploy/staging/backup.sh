#!/usr/bin/env sh
# Backs up the database and private uploads of this stack.
#   ./backup.sh                 writes to ./backups (override with BACKUP_DIR)
# Keeps RETENTION_DAYS of backups (default 14). Safe to run from cron while the site is up:
# pg_dump takes a consistent snapshot without locking writers.
#
# These files contain the whole database. Keep the directory readable by its owner only,
# and copy backups OFF this server (object storage or another machine) for real protection.
set -eu
cd "$(dirname "$0")"
BACKUP_DIR="${BACKUP_DIR:-$(pwd)/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
umask 077
mkdir -p "$BACKUP_DIR"

DB_FILE="$BACKUP_DIR/afterclass-db-$STAMP.dump"
FILES_FILE="$BACKUP_DIR/afterclass-files-$STAMP.tar.gz"

# Custom-format dump: compressed, and restorable selectively with pg_restore.
docker compose ${COMPOSE_ARGS:-} exec -T db pg_dump -U afterclass_owner -d afterclass --format=custom --no-owner > "$DB_FILE.partial"
mv "$DB_FILE.partial" "$DB_FILE"

# Private uploads (the storage volume), read-only.
docker compose ${COMPOSE_ARGS:-} run --rm --no-deps -T --user root --entrypoint sh web -c "tar -czf - -C /data storage 2>/dev/null" > "$FILES_FILE.partial"
mv "$FILES_FILE.partial" "$FILES_FILE"

sha256sum "$DB_FILE" "$FILES_FILE" > "$BACKUP_DIR/afterclass-$STAMP.sha256"

find "$BACKUP_DIR" -name 'afterclass-*' -type f -mtime "+$RETENTION_DAYS" -delete

echo "backup ok: $(basename "$DB_FILE") ($(du -h "$DB_FILE" | cut -f1)), $(basename "$FILES_FILE") ($(du -h "$FILES_FILE" | cut -f1))"
