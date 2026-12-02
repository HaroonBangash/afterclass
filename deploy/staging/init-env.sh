#!/usr/bin/env sh
# Creates deploy/staging/.env with fresh random secrets. Run once on the server.
#   ./init-env.sh staging.example.org
set -eu
cd "$(dirname "$0")"
[ -f .env ] && { echo ".env already exists; refusing to overwrite it." >&2; exit 1; }
[ $# -ge 1 ] || { echo "Usage: ./init-env.sh <domain> [web-port]" >&2; exit 1; }
rand() { openssl rand -hex "$1"; }
umask 077
cat > .env <<ENV
STAGING_DOMAIN=$1
WEB_PORT=${2:-3100}
MAILPIT_PORT=8125
OWNER_DB_PASSWORD=$(rand 24)
APP_DB_PASSWORD=$(rand 24)
APP_ENCRYPTION_KEY=$(rand 32)
IP_HASH_SALT=$(rand 24)
AUTOMATION_SIGNING_SECRET=$(rand 32)
SIMULATED_PAYMENTS_WEBHOOK_SECRET=$(rand 32)
DEMO_PASSWORD=$(rand 12)
MAILPIT_PASSWORD=$(rand 12)
ENV
echo "Wrote $(pwd)/.env (readable by this user only)."
