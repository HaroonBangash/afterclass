# Production infrastructure plan

What exists today, what was verified, and what production needs. Nothing here has been
bought or deployed beyond the existing staging site.

## 1. Environments

| Environment | Purpose | Where | Data | Status |
|---|---|---|---|---|
| Development | Day-to-day work | Developer machine: Docker PostgreSQL, `npm run dev` | Synthetic seed | Exists |
| Test | Automated tests | `afterclass_test` database, recreated per run | Fixtures | Exists |
| Staging | Review builds, owner demos, pilot rehearsal | Hostinger VPS, Docker stack in `/opt/afterclass`, behind the server's nginx | Synthetic only | Exists, see section 3 |
| Production | Real users | **Not created** | Real | Needs the decisions in section 9 |

Rules: each environment has its own database, secrets, storage and signing keys; nothing
is shared or copied downward except code. Production data is never restored into staging
without anonymisation. Staging must never accept real payments or deliver real email.

## 2. Recommended production shape

Start small and boring; the architecture is a single deployable plus a worker.

| Component | Recommendation for the controlled beta | Why |
|---|---|---|
| App and worker | A **dedicated** VPS or small container platform (2 vCPU, 4 GB minimum), not the server that hosts unrelated websites | Isolation: a compromise or overload of another site must not reach AfterClass |
| Database | **Managed PostgreSQL 17** with automated daily backups and point-in-time recovery | Backups, patching and failover are the provider's job |
| File storage | Private S3-compatible bucket (`STORAGE_ADAPTER=s3`), no public access, versioning on | The adapter exists; local disk does not survive a server loss |
| Malware scanning | ClamAV service next to the app (`FILE_SCANNER=clamav`) | Required by production configuration |
| TLS and edge | Managed certificate; a CDN/WAF in front with rate limiting on `/login`, `/register`, `/api/v1/auth/*` | Edge limiting is finding S-17 |
| Email | Transactional provider with SPF, DKIM and DMARC on the real domain | Production refuses to start without SMTP |
| Error monitoring | Hosted error tracker (Sentry or equivalent) for web, worker and mobile | Not integrated yet: needs an account |
| Uptime | External uptime check on `/api/v1/health` every minute, alerting by phone | An on-server watchdog cannot report a dead server |
| Logs | Ship container logs to a hosted log service with 30-day retention | Local rotation is in place; it is not searchable |
| Secrets | Platform secret store or a root-only env file; rotated on staff change | Never in the repository |

A single region is fine for the beta. Choose the region with the data-protection adviser.

## 3. Staging as deployed

- Ubuntu VPS shared with other websites (tecbro.co, coursepilot). AfterClass runs as its
  own Docker Compose project (`afterclass-staging`) with its own network and volumes, on
  loopback-only ports, proxied by one nginx site with its own Let's Encrypt certificate.
- Services: `web`, `worker`, `db` (PostgreSQL 17), `migrate` (one-shot), `mailpit` (catches
  all email), `clamav` (malware scanning).
- Protection: HTTPS only with HSTS; `X-Robots-Tag: noindex` on every response; an extra
  password at the web server for every page (the API keeps its own authentication so the
  mobile app can reach it); demo accounts use a staging-only generated password; staff need
  a second factor; the simulated payment provider only.
- Secrets: generated on the server by `init-env.sh`, stored in `deploy/staging/.env`
  (owner-readable), never committed.
- Logs: Docker `json-file`, rotated at 5 × 20 MB per service. `docker compose logs -f web`.

Because the server is shared, staging must hold synthetic data only. This is not an
acceptable home for production.

## 4. Backups and restore

Scripts in `deploy/staging/`:

- `backup.sh` — consistent `pg_dump` (custom format) plus an archive of private uploads,
  checksummed, owner-readable, 14-day retention. Runs daily from cron on staging.
- `restore-test.sh` — restores the newest dump into a **throwaway** PostgreSQL container,
  compares row counts with the live database, checks every ledger entry still balances and
  that the guard triggers came back, then deletes the container.

**Verified on the staging server (2 December 2026):** backup written (380 KB), checksum
verified, restore succeeded: 19 accounts, 198 audit events, 7 journal entries / 20 lines,
7 migrations, ledger balanced, 19 guard triggers present.

Gaps for production: backups currently stay on the same server (copy them to object
storage in another location); no point-in-time recovery (use managed PostgreSQL); the
restore test should run on a schedule and alert on failure.

Targets to agree: recovery point objective 15 minutes (needs point-in-time recovery),
recovery time objective 2 hours.

### Restoring for real

1. Stop `web` and `worker`: `docker compose stop web worker`.
2. Take a fresh backup of the current state, even if it is damaged.
3. Create an empty database, create the `afterclass_app` role, `pg_restore --no-owner --exit-on-error`.
4. Run `npm run db:migrate` (re-applies grants and sets the app role password).
5. Restore the uploads archive into the storage volume or bucket.
6. Start `web` and `worker`; check `/api/v1/health`; run reconciliation in the ops console.
7. Record the incident (section 8).

## 5. Deployments, migrations and rollback

`deploy/staging/release.sh <tag>` on the server: backup → build the image under its own tag
→ start (the `migrate` service applies pending migrations before `web` starts) → health
check → record. If the health check fails, the previous image is started again.
`release.sh --rollback` returns to the previously running image.

Migration rules:

- Forward-only, additive first. A migration never drops or renames something the running
  code still uses. Removing a column takes two releases: stop using it, then drop it.
- The app connects as `afterclass_app`; only the `migrate` step holds the owner connection.
- Every production migration is rehearsed on staging against a restored copy first.
- A code rollback is always possible after an additive migration. A destructive migration
  is reversed with a new migration plus, if data was lost, a restore.

Release checklist: tests green (unit, integration, browser) → deploy to staging → smoke
test → backup → deploy to production in a quiet period → watch errors for 30 minutes.

## 6. Health, monitoring and logs

| Signal | Today | Production |
|---|---|---|
| Liveness | `GET /api/v1/health` (checks the database and that the app is not on a privileged role); container health checks | Same, plus an external uptime monitor |
| Watchdog | `deploy/staging/monitor.sh` from cron every 5 minutes: web health, containers, disk, memory, backup age, dead-lettered events; optional `ALERT_WEBHOOK` | Hosted monitoring and alert routing |
| Application errors | Container logs only | Error tracker with release tagging |
| Business health | Ops console: queue depths, finance exceptions, reconciliation, dead letters | Alerts when a queue passes its service level |
| Audit | Append-only `audit_events` in the database | Export to cold storage on a schedule |

## 7. Private file storage

Uploads are written to quarantine, scanned, and only then moved to the served area; a
file is never served unless its scan state is `clean`. Downloads go through the
application with an authorisation check and a short-lived signed link; nothing is public.
Staging uses the local-disk adapter and a real ClamAV daemon. Production should use the
S3 adapter. **The S3 adapter has not been run against a live bucket.**

## 8. Incident response (first version)

| Severity | Examples | Response |
|---|---|---|
| SEV1 | Data exposed to the wrong person; money wrong; site down for everyone | Immediately: owner and engineer. Contain first (maintenance mode, revoke sessions/keys), then investigate |
| SEV2 | A core journey broken for many; payouts or webhooks stuck | Within 1 hour in working hours |
| SEV3 | Degraded feature, workaround exists | Next working day |

Steps: detect → declare and name one incident lead → contain → communicate (status note
to affected users; regulator and users within the legal deadline if personal data was
breached — confirm the deadline with the legal adviser) → fix → verify → write up within
5 days with causes and actions. Useful levers: `docker compose stop web` (site off),
revoke all sessions (`UPDATE auth_sessions SET revoked_at = now()` as owner), revoke
automation keys in the ops console, hold all payouts in the ops console, `release.sh
--rollback`. A named on-call person and a contact route for security reports are needed
before the beta.

## 9. Decisions needed before a production environment is created

1. Hosting provider, region and budget (a rough beta footprint: one small app server, managed PostgreSQL, object storage, email, error tracking, uptime monitoring).
2. The production domain and who controls DNS.
3. Payment provider, jurisdiction and payout countries (blocks any real money).
4. Who is on call, and who may access production data.
5. Backup retention period and the data-retention schedule (legal).
