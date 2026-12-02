#!/usr/bin/env sh
# Loads the synthetic demo accounts into an EMPTY staging database, using the
# DEMO_PASSWORD from .env instead of the password documented in the README.
# The seed runs in development mode so it can read its own verification emails;
# those captured emails are deleted afterwards.
set -eu
cd "$(dirname "$0")"
docker compose ${COMPOSE_ARGS:-} run --rm -e AFTERCLASS_ENV=development -e MAIL_ADAPTER=console migrate npm run seed -w @afterclass/server
docker compose ${COMPOSE_ARGS:-} exec -T db psql -U afterclass_owner -d afterclass -c "TRUNCATE afterclass.dev_mailbox" >/dev/null
echo
echo "Demo password and staff authenticator secrets:"
echo "  docker compose ${COMPOSE_ARGS:-} run --rm migrate cat /app/.data/dev-credentials.json"
echo "Current staff code:"
echo "  docker compose ${COMPOSE_ARGS:-} run --rm migrate npm run totp -w @afterclass/server -- admin@afterclass.example"
