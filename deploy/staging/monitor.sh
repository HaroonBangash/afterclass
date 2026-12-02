#!/usr/bin/env sh
# Minimal watchdog for a single-server deployment. Run from cron every 5 minutes:
#   */5 * * * * /opt/afterclass/deploy/staging/monitor.sh >> /var/log/afterclass-monitor.log 2>&1
# Prints one line only when something is wrong (so the log stays readable) and exits non-zero.
# Set ALERT_WEBHOOK to a chat/incident webhook URL to be notified; without it, it only logs.
set -u
cd "$(dirname "$0")"
port="$(grep '^WEB_PORT=' .env | cut -d= -f2)"
now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
problems=""

curl -fsS --max-time 10 "http://127.0.0.1:${port:-3100}/api/v1/health" >/dev/null 2>&1 || problems="$problems web-health-failed"

for service in db web worker; do
  state="$(docker compose ps --format '{{.Service}} {{.State}}' 2>/dev/null | grep "^$service " | cut -d' ' -f2)"
  [ "$state" = "running" ] || problems="$problems $service-${state:-missing}"
done

disk="$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')"
[ "$disk" -lt 85 ] || problems="$problems disk-${disk}pct"

mem="$(free -m | awk '/^Mem:/ {print int($7*100/$2)}')"
[ "$mem" -gt 8 ] || problems="$problems memory-available-${mem}pct"

newest="$(ls -1t backups/afterclass-db-*.dump 2>/dev/null | head -1)"
if [ -z "$newest" ] || [ -n "$(find "$newest" -mmin +1560 2>/dev/null)" ]; then problems="$problems backup-older-than-26h"; fi

dead="$(docker compose exec -T db psql -At -U afterclass_owner -d afterclass -c "SELECT count(*) FROM afterclass.outbox WHERE dead_letter_at IS NOT NULL" 2>/dev/null || echo "?")"
[ "$dead" = "0" ] || [ "$dead" = "?" ] || problems="$problems outbox-dead-letters-$dead"

[ -z "$problems" ] && exit 0
echo "$now ALERT:$problems"
if [ -n "${ALERT_WEBHOOK:-}" ]; then
  curl -fsS --max-time 10 -X POST -H 'content-type: application/json' -d "{\"text\":\"AfterClass staging:$problems\"}" "$ALERT_WEBHOOK" >/dev/null 2>&1 || true
fi
exit 1
