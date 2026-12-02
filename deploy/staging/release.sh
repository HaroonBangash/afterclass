#!/usr/bin/env sh
# Runs ON THE SERVER, from deploy/staging, after new code has been copied into place.
#   ./release.sh <tag>      e.g. ./release.sh 3f2a91c
#   ./release.sh --rollback switch back to the previously running image
#
# Order: backup -> build image under its own tag -> start (migrations run first) -> health
# check -> record. If the health check fails the previous image is started again. Database
# migrations are forward-only, so a rollback returns to the previous CODE; a migration that
# removed something must be reversed with a new migration (see docs/INFRASTRUCTURE.md).
set -eu
cd "$(dirname "$0")"
STATE=".release"
CURRENT="$(cat "$STATE/current" 2>/dev/null || echo latest)"
mkdir -p "$STATE"
PROFILE_ARGS="${PROFILE_ARGS:-}"

health() {
  port="$(grep '^WEB_PORT=' .env | cut -d= -f2)"
  i=0
  while [ "$i" -lt 40 ]; do
    if curl -fsS "http://127.0.0.1:${port:-3100}/api/v1/health" >/dev/null 2>&1; then return 0; fi
    i=$((i + 1)); sleep 3
  done
  return 1
}

start() { IMAGE_TAG="$1" docker compose $PROFILE_ARGS up -d --remove-orphans; }

if [ "${1:-}" = "--rollback" ]; then
  PREVIOUS="$(cat "$STATE/previous" 2>/dev/null || true)"
  [ -n "$PREVIOUS" ] || { echo "No previous release recorded." >&2; exit 1; }
  echo "Rolling back from $CURRENT to $PREVIOUS"
  start "$PREVIOUS"
  health || { echo "Rollback image is not healthy either. Investigate: docker compose logs web" >&2; exit 1; }
  echo "$CURRENT" > "$STATE/previous"; echo "$PREVIOUS" > "$STATE/current"
  echo "rolled back to $PREVIOUS"
  exit 0
fi

TAG="${1:?Usage: ./release.sh <tag> | --rollback}"
echo "== backup before release"
./backup.sh
echo "== build $TAG"
IMAGE_TAG="$TAG" docker compose build web
echo "== start $TAG"
start "$TAG"
if health; then
  [ "$CURRENT" = "$TAG" ] || echo "$CURRENT" > "$STATE/previous"
  echo "$TAG" > "$STATE/current"
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $TAG" >> "$STATE/history"
  echo "released $TAG (previous: $(cat "$STATE/previous" 2>/dev/null || echo none))"
else
  echo "Health check failed for $TAG; starting $CURRENT again" >&2
  docker compose logs --tail 40 web migrate >&2 || true
  start "$CURRENT" || true
  exit 1
fi
