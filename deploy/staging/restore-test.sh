#!/usr/bin/env sh
# Proves that the newest backup can actually be restored.
#   ./restore-test.sh [path-to-dump]
# Restores into a THROWAWAY PostgreSQL container (never the live database), compares row
# counts of key tables with the live database, checks the ledger still balances, and removes
# the container. Exit code 0 means the backup is usable.
set -eu
cd "$(dirname "$0")"
BACKUP_DIR="${BACKUP_DIR:-$(pwd)/backups}"
DUMP="${1:-$(ls -1t "$BACKUP_DIR"/afterclass-db-*.dump 2>/dev/null | head -1)}"
[ -n "$DUMP" ] && [ -f "$DUMP" ] || { echo "No dump found in $BACKUP_DIR" >&2; exit 1; }

if [ -f "${DUMP%/*}/$(basename "$DUMP" .dump | sed 's/afterclass-db-/afterclass-/').sha256" ]; then
  ( cd "$(dirname "$DUMP")" && grep "$(basename "$DUMP")" "$(basename "$DUMP" .dump | sed 's/afterclass-db-/afterclass-/').sha256" | sha256sum -c - >/dev/null ) && echo "checksum ok"
fi

NAME="afterclass-restore-test-$$"
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --name "$NAME" -e POSTGRES_USER=afterclass_owner -e POSTGRES_PASSWORD=restore_test_only -e POSTGRES_DB=afterclass postgres:17-alpine >/dev/null
i=0
until docker exec "$NAME" pg_isready -U afterclass_owner -d afterclass >/dev/null 2>&1; do
  i=$((i + 1)); [ "$i" -gt 60 ] && { echo "restore database did not start" >&2; exit 1; }
  sleep 1
done
sleep 2

# The dump references the application role in grants and policies.
docker exec "$NAME" psql -q -U afterclass_owner -d afterclass -c "CREATE ROLE afterclass_app NOLOGIN" >/dev/null
docker exec -i "$NAME" pg_restore -U afterclass_owner -d afterclass --no-owner --exit-on-error < "$DUMP"

COUNTS="SELECT 'accounts', count(*) FROM afterclass.accounts
UNION ALL SELECT 'bookings', count(*) FROM afterclass.bookings
UNION ALL SELECT 'journal_entries', count(*) FROM afterclass.journal_entries
UNION ALL SELECT 'journal_lines', count(*) FROM afterclass.journal_lines
UNION ALL SELECT 'audit_events', count(*) FROM afterclass.audit_events
UNION ALL SELECT 'migrations', count(*) FROM public.afterclass_migrations
ORDER BY 1"

RESTORED="$(docker exec "$NAME" psql -At -U afterclass_owner -d afterclass -c "$COUNTS")"
LIVE="$(docker compose ${COMPOSE_ARGS:-} exec -T db psql -At -U afterclass_owner -d afterclass -c "$COUNTS")"
echo "restored:"; echo "$RESTORED" | sed 's/^/  /'

# Row counts can only have grown on the live side since the dump was taken, and core tables are never empty.
STATUS=0
for table in accounts journal_entries journal_lines audit_events migrations bookings; do
  restored="$(echo "$RESTORED" | grep "^$table|" | cut -d'|' -f2)"
  live="$(echo "$LIVE" | grep "^$table|" | cut -d'|' -f2)"
  if [ -z "$restored" ] || [ "$restored" -gt "$live" ]; then echo "MISMATCH $table restored=$restored live=$live" >&2; STATUS=3; fi
  if [ "$table" = "migrations" ] && [ "$restored" != "$live" ]; then echo "MISMATCH migrations restored=$restored live=$live" >&2; STATUS=3; fi
done

# Double-entry invariant: every restored journal entry must still balance.
UNBALANCED="$(docker exec "$NAME" psql -At -U afterclass_owner -d afterclass -c "SELECT count(*) FROM (SELECT entry_id FROM afterclass.journal_lines GROUP BY entry_id HAVING sum(debit_minor) <> sum(credit_minor)) t")"
[ "$UNBALANCED" = "0" ] || { echo "LEDGER: $UNBALANCED unbalanced entries after restore" >&2; STATUS=4; }

# Guards must come back with the data.
TRIGGERS="$(docker exec "$NAME" psql -At -U afterclass_owner -d afterclass -c "SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'afterclass' AND NOT t.tgisinternal")"
[ "$TRIGGERS" -gt 0 ] || { echo "No triggers restored" >&2; STATUS=5; }

[ "$STATUS" -eq 0 ] && echo "restore test ok: $(basename "$DUMP") — ledger balanced, $TRIGGERS guard triggers present" || echo "restore test FAILED ($STATUS)" >&2
exit "$STATUS"
