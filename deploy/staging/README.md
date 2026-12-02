# Staging deployment (single VPS, Docker)

A complete staging copy of AfterClass on one server: web app, worker, PostgreSQL,
a mail catcher and (optionally) Caddy for HTTPS. **Synthetic data and simulated payments
only.** Do not put real users or real personal data on staging.

Tested locally: the image builds, the stack starts healthy, migrations run, the seed
loads with a generated password, the README password is refused, `/dev/mailbox` is closed.

## Requirements

- A Linux VPS with Docker Engine and the compose plugin, 2 GB RAM or more (the image build needs it).
- A host name pointing at the server (for example `staging.yourdomain.com`). Without a
  domain, `<ip-with-dashes>.sslip.io` (for example `203-0-113-7.sslip.io`) works and still gets a real certificate.

## First deployment

```
git clone https://github.com/HaroonBangash/afterclass.git && cd afterclass/deploy/staging
./init-env.sh staging.yourdomain.com      # writes .env with fresh random secrets
docker compose --profile caddy up -d --build   # Caddy on 80/443 with automatic HTTPS
./seed.sh                                  # demo accounts with the generated password
```

If the server **already runs a web server on ports 80/443**, leave out `--profile caddy`.
The app then listens on `127.0.0.1:3100` (and the mail inbox on `127.0.0.1:8125`); point
the existing proxy at those and add the header `X-Robots-Tag: noindex, nofollow`.

### Behind an existing nginx

This is how the current staging server is set up: the stack runs without the `caddy`
profile on `127.0.0.1:3210`, and one nginx site proxies to it (`/` → the web port,
`/_mail` → the Mailpit port) with `X-Forwarded-For`, `X-Forwarded-Proto` and
`X-Robots-Tag: noindex` set, and a certificate from `certbot --nginx`.

When the repository is private, copy the code up instead of cloning:

```
git archive --format=tar HEAD | ssh <user>@<server> 'tar -x -C /opt/afterclass'
ssh <user>@<server> 'cd /opt/afterclass/deploy/staging && docker compose up -d --build'
```

## Signing in

- Demo accounts are listed in the main README; the password is `DEMO_PASSWORD` in `.env`, not the one in the README.
- Staff need a second factor. Add the secrets to an authenticator app, or print a code:
  ```
  docker compose run --rm migrate cat /app/.data/dev-credentials.json
  docker compose run --rm migrate npm run totp -w @afterclass/server -- admin@afterclass.example
  ```
- Email sent by staging (verification links, resets) is caught at `https://<domain>/_mail/`
  — user `staging`, password `MAILPIT_PASSWORD` in `.env`. Nothing is delivered to real inboxes.

## Updating

```
git pull && docker compose up -d --build     # add --profile caddy if you use it
```

Migrations run automatically before the app starts.

## Starting again with clean demo data

```
docker compose down
docker volume rm afterclass-staging_pgdata afterclass-staging_state afterclass-staging_storage
docker compose up -d && ./seed.sh
```

## Notes

- The app runs in production mode with every production safeguard on; only the demo seed
  runs in development mode, as a one-off command, so the production seed guard stays intact.
- Secrets live only in `deploy/staging/.env` on the server (git-ignored, owner-readable).
- Back up the `pgdata` volume if staging data matters to you.
